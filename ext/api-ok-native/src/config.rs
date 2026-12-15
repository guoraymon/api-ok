use std::{collections::BTreeMap, io::ErrorKind, path::Path};

use serde::Deserialize;

use crate::{EnvVariable, WorkspaceConfig, WorkspaceEnvironment};

const WORKSPACE_CONFIG_FILE: &str = ".workspace.json";

#[derive(Deserialize)]
struct RawWorkspaceConfig {
    name: Option<String>,
    active: Option<String>,
    #[serde(default)]
    environments: Vec<RawWorkspaceEnvironment>,
}

#[derive(Deserialize)]
struct RawWorkspaceEnvironment {
    name: String,
    #[serde(default)]
    variables: BTreeMap<String, String>,
}

pub(crate) fn parse_workspace_config(content: &str) -> Result<WorkspaceConfig, String> {
    let raw: RawWorkspaceConfig =
        serde_json::from_str(content).map_err(|err| format!("Invalid .workspace.json: {err}"))?;

    let environments = raw
        .environments
        .into_iter()
        .map(|env| WorkspaceEnvironment {
            name: env.name,
            variables: env
                .variables
                .into_iter()
                .map(|(key, value)| EnvVariable { key, value })
                .collect(),
        })
        .collect();

    Ok(WorkspaceConfig {
        name: raw.name,
        active: raw.active,
        environments,
    })
}

pub(crate) fn read_workspace_config_file(
    workspace_dir: &Path,
) -> Result<Option<WorkspaceConfig>, String> {
    let path = workspace_dir.join(WORKSPACE_CONFIG_FILE);
    match std::fs::read_to_string(&path) {
        Ok(content) => parse_workspace_config(&content).map(Some),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

pub(crate) fn update_active_environment(workspace_dir: &Path, active: &str) -> Result<(), String> {
    let path = workspace_dir.join(WORKSPACE_CONFIG_FILE);
    let content = std::fs::read_to_string(&path).map_err(|err| err.to_string())?;
    let mut value: serde_json::Value =
        serde_json::from_str(&content).map_err(|err| format!("Invalid .workspace.json: {err}"))?;
    let obj = value
        .as_object_mut()
        .ok_or_else(|| "Invalid .workspace.json: root must be an object".to_string())?;
    obj.insert(
        "active".to_string(),
        serde_json::Value::String(active.to_string()),
    );
    let updated = serde_json::to_string_pretty(&value).map_err(|err| err.to_string())?;
    std::fs::write(&path, format!("{updated}\n")).map_err(|err| err.to_string())
}

pub(crate) fn save_workspace_environments(
    workspace_dir: &Path,
    environments: &[WorkspaceEnvironment],
    active: Option<&str>,
) -> Result<WorkspaceConfig, String> {
    let path = workspace_dir.join(WORKSPACE_CONFIG_FILE);
    let mut value: serde_json::Value = match std::fs::read_to_string(&path) {
        Ok(content) => {
            serde_json::from_str(&content).map_err(|err| format!("Invalid .workspace.json: {err}"))?
        }
        Err(err) if err.kind() == ErrorKind::NotFound => {
            serde_json::Value::Object(serde_json::Map::new())
        }
        Err(err) => return Err(err.to_string()),
    };

    let obj = value
        .as_object_mut()
        .ok_or_else(|| "Invalid .workspace.json: root must be an object".to_string())?;

    let env_values: Vec<serde_json::Value> = environments
        .iter()
        .map(|env| {
            let mut vars = serde_json::Map::new();
            for v in &env.variables {
                let key = v.key.trim();
                if !key.is_empty() {
                    vars.insert(key.to_string(), serde_json::Value::String(v.value.clone()));
                }
            }
            let mut env_obj = serde_json::Map::new();
            env_obj.insert("name".to_string(), serde_json::Value::String(env.name.clone()));
            env_obj.insert("variables".to_string(), serde_json::Value::Object(vars));
            serde_json::Value::Object(env_obj)
        })
        .collect();

    obj.insert(
        "environments".to_string(),
        serde_json::Value::Array(env_values),
    );

    match active {
        Some(name) if !name.trim().is_empty() => {
            obj.insert(
                "active".to_string(),
                serde_json::Value::String(name.to_string()),
            );
        }
        _ => {
            obj.remove("active");
        }
    }

    let updated = serde_json::to_string_pretty(&value).map_err(|err| err.to_string())?;
    std::fs::write(&path, format!("{updated}\n")).map_err(|err| err.to_string())?;

    parse_workspace_config(&updated)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_workspace_config_json() {
        let raw = r#"{
  "name": "Demo Workspace",
  "active": "staging",
  "environments": [
    {
      "name": "staging",
      "variables": {
        "host": "https://api.example.com/",
        "token": "demo-token"
      }
    }
  ]
}"#;
        let cfg = parse_workspace_config(raw).expect("valid config");
        assert_eq!(cfg.name.as_deref(), Some("Demo Workspace"));
        assert_eq!(cfg.active.as_deref(), Some("staging"));
        assert_eq!(cfg.environments.len(), 1);
        assert_eq!(cfg.environments[0].name, "staging");
        assert_eq!(cfg.environments[0].variables.len(), 2);
        assert!(cfg.environments[0]
            .variables
            .iter()
            .any(|v| v.key == "host" && v.value == "https://api.example.com/"));
    }

    #[test]
    fn saves_workspace_environments_and_preserves_name() {
        let dir = std::env::temp_dir().join(format!(
            "api-ok-config-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        std::fs::write(
            dir.join(WORKSPACE_CONFIG_FILE),
            r#"{"name": "My API", "active": "old", "environments": []}"#,
        )
        .expect("write initial config");

        let envs = vec![WorkspaceEnvironment {
            name: "prod".to_string(),
            variables: vec![
                EnvVariable {
                    key: "host".to_string(),
                    value: "https://prod.example.com".to_string(),
                },
                EnvVariable {
                    key: "  ".to_string(),
                    value: "ignored".to_string(),
                },
            ],
        }];

        let saved = save_workspace_environments(&dir, &envs, Some("prod"))
            .expect("save environments");
        assert_eq!(saved.name.as_deref(), Some("My API"));
        assert_eq!(saved.active.as_deref(), Some("prod"));
        assert_eq!(saved.environments.len(), 1);
        assert_eq!(saved.environments[0].name, "prod");
        assert_eq!(saved.environments[0].variables.len(), 1);
        assert_eq!(saved.environments[0].variables[0].key, "host");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
