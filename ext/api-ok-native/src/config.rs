use std::{collections::BTreeMap, io::ErrorKind, path::Path};

use serde::Deserialize;

use crate::{EnvVariable, WorkspaceConfig, WorkspaceEnvironment};

const WORKSPACE_CONFIG_FILE: &str = ".api-ok.json";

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
        serde_json::from_str(content).map_err(|err| format!("Invalid .api-ok.json: {err}"))?;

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
        serde_json::from_str(&content).map_err(|err| format!("Invalid .api-ok.json: {err}"))?;
    let obj = value
        .as_object_mut()
        .ok_or_else(|| "Invalid .api-ok.json: root must be an object".to_string())?;
    obj.insert(
        "active".to_string(),
        serde_json::Value::String(active.to_string()),
    );
    let updated = serde_json::to_string_pretty(&value).map_err(|err| err.to_string())?;
    std::fs::write(&path, format!("{updated}\n")).map_err(|err| err.to_string())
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
}
