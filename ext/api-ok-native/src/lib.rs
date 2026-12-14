//! The app's Rust, an nshm of its own (`nsh.json` `"dependencies"`): what
//! `App.tsx` imports from `api-ok-native`. Their TypeScript declarations are
//! generated from these types into `.nsh/types/api-ok-native.d.ts`.

use std::path::Path;

use nsh_core::{file_dialog::OpenDialog, prelude::*};

/// What the nshm exports to TSX, imported from `api-ok-native`.
#[native_module("api-ok-native")]
fn native(registry: &mut Registry) {
    registry.module::<Server>();
}

/// A directory or file entry in a workspace tree, matching `nsh/base`'s `TreeItem`.
#[derive(JsObject)]
pub struct WorkspaceNode {
    /// Unique identifier for the node (its full path).
    pub id: String,
    /// Display name (file or directory name).
    pub label: String,
    /// Child nodes, populated when loaded.
    pub children: Option<Vec<WorkspaceNode>>,
    /// `true` for directories whose children are loaded on expansion.
    pub expandable: Option<bool>,
}

/// A single HTTP header key-value pair.
#[derive(JsObject)]
pub struct HttpHeader {
    /// Header name.
    pub key: String,
    /// Header value.
    pub value: String,
}

/// A parsed HTTP request from a `.http` or `.rest` file.
#[derive(JsObject)]
pub struct HttpRequest {
    /// HTTP method (e.g. `GET`, `POST`).
    pub method: String,
    /// Target request URL.
    pub url: String,
    /// Request headers.
    pub headers: Vec<HttpHeader>,
    /// Request body text.
    pub body: String,
}

/// Native workspace operations exported to TSX.
#[module]
pub struct Server;

#[module]
impl Server {
    /// Opens a native directory picker and resolves with the selected workspace path, or `null` if cancelled.
    pub async fn pick_workspace() -> Result<Option<String>, String> {
        let paths = pick_paths(OpenDialog::folders())
            .await
            .map_err(|err| err.to_string())?;

        let path = paths
            .and_then(|p| p.into_iter().next())
            .map(|p| p.to_string_lossy().into_owned());

        Ok(path)
    }

    /// Lists the direct children of `path`, sorted with directories first and then alphabetically.
    pub async fn list_dir(path: String) -> Result<Vec<WorkspaceNode>, String> {
        blocking(move || read_dir_nodes(Path::new(&path)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Reads and parses a `.http` or `.rest` file into an `HttpRequest`.
    pub async fn read_request(path: String) -> Result<HttpRequest, String> {
        blocking(move || read_and_parse_request(Path::new(&path)))
            .await
            .map_err(|err| err.to_string())?
    }
}

const IGNORED_DIRS: &[&str] = &[".git"];
const ALLOWED_EXTENSIONS: &[&str] = &["http", "rest"];

fn is_allowed_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ALLOWED_EXTENSIONS.iter().any(|a| ext.eq_ignore_ascii_case(a)))
        .unwrap_or(false)
}

fn read_dir_nodes(dir: &Path) -> Result<Vec<WorkspaceNode>, String> {
    let entries = std::fs::read_dir(dir).map_err(|err| err.to_string())?;
    let mut nodes = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let label = entry.file_name().to_string_lossy().into_owned();
        let is_dir = entry
            .file_type()
            .map(|ft| ft.is_dir() || (ft.is_symlink() && path.is_dir()))
            .unwrap_or(false);

        if is_dir {
            if IGNORED_DIRS.contains(&label.as_str()) {
                continue;
            }
        } else if !is_allowed_file(&path) {
            continue;
        }

        let label = if is_dir {
            label
        } else {
            path.file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or(label)
        };

        nodes.push(WorkspaceNode {
            id: path.to_string_lossy().into_owned(),
            label,
            children: None,
            expandable: if is_dir { Some(true) } else { None },
        });
    }

    nodes.sort_by(|a, b| {
        let a_dir = a.expandable.unwrap_or(false);
        let b_dir = b.expandable.unwrap_or(false);
        b_dir
            .cmp(&a_dir)
            .then_with(|| a.label.to_lowercase().cmp(&b.label.to_lowercase()))
            .then_with(|| a.label.cmp(&b.label))
    });

    Ok(nodes)
}

fn read_and_parse_request(path: &Path) -> Result<HttpRequest, String> {
    let content = std::fs::read_to_string(path).map_err(|err| err.to_string())?;
    Ok(parse_http_request(&content))
}

fn parse_http_request(content: &str) -> HttpRequest {
    let normalized = content.replace("\r\n", "\n");
    let mut lines = normalized.lines();

    let mut method = "GET".to_string();
    let mut url = String::new();

    // 1. Find the first request line (skip blank lines and comments).
    for line in lines.by_ref() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let (Some(first), Some(second)) = (parts.next(), parts.next()) {
            method = first.to_ascii_uppercase();
            url = second.to_string();
        } else {
            url = trimmed.to_string();
        }
        break;
    }

    // 2. Parse headers until the first blank line or `###` separator.
    let mut headers = Vec::new();
    for line in lines.by_ref() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if trimmed.starts_with("###") {
            return HttpRequest {
                method,
                url,
                headers,
                body: String::new(),
            };
        }
        if trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            headers.push(HttpHeader {
                key: k.trim().to_string(),
                value: v.trim().to_string(),
            });
        }
    }

    // 3. Collect remaining lines as body until EOF or `###`.
    let body_lines: Vec<&str> = lines
        .take_while(|line| !line.trim_start().starts_with("###"))
        .collect();
    let body = body_lines.join("\n").trim_end_matches('\n').to_string();

    HttpRequest {
        method,
        url,
        headers,
        body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_post_request_with_headers_and_body() {
        let raw = "\
# Create user
POST https://api.example.com/users HTTP/1.1
Content-Type: application/json
Authorization: Bearer token123

{
  \"name\": \"alice\"
}
";
        let req = parse_http_request(raw);
        assert_eq!(req.method, "POST");
        assert_eq!(req.url, "https://api.example.com/users");
        assert_eq!(req.headers.len(), 2);
        assert_eq!(req.headers[0].key, "Content-Type");
        assert_eq!(req.headers[0].value, "application/json");
        assert_eq!(req.headers[1].key, "Authorization");
        assert_eq!(req.headers[1].value, "Bearer token123");
        assert_eq!(req.body, "{\n  \"name\": \"alice\"\n}");
    }

    #[test]
    fn defaults_method_to_get_when_omitted() {
        let req = parse_http_request("https://api.example.com/ping\n");
        assert_eq!(req.method, "GET");
        assert_eq!(req.url, "https://api.example.com/ping");
        assert!(req.headers.is_empty());
        assert!(req.body.is_empty());
    }
}
