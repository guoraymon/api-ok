//! The app's Rust, an nshm of its own (`nsh.json` `"dependencies"`): what
//! `App.tsx` imports from `api-ok-native`. Their TypeScript declarations are
//! generated from these types into `.nsh/types/api-ok-native.d.ts`.

mod config;
mod http_file;
mod json_lint;
mod workspace;

use std::{path::Path, time::Instant};

use nsh_core::{
    file_dialog::OpenDialog,
    platform::{HttpBody, HttpCache},
    prelude::{JsObject, Registry, blocking, fetch, module, native_module, pick_paths},
};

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

/// An HTTP response returned by `Server.sendRequest`.
#[derive(JsObject)]
pub struct HttpResponse {
    /// HTTP status code (e.g. `200`, `404`).
    pub status: u16,
    /// `true` when status is in `200..300`.
    pub ok: bool,
    /// Elapsed request time in milliseconds.
    pub duration_ms: u32,
    /// Response body size in bytes.
    pub size_bytes: u32,
    /// Response headers.
    pub headers: Vec<HttpHeader>,
    /// Response body as UTF-8 text.
    pub body: String,
}

/// A single environment variable key-value pair.
#[derive(JsObject)]
pub struct EnvVariable {
    /// Variable name (e.g. `host`).
    pub key: String,
    /// Variable value.
    pub value: String,
}

/// An environment entry defined in `.workspace.json`.
#[derive(JsObject)]
pub struct WorkspaceEnvironment {
    /// Environment name (e.g. `staging`).
    pub name: String,
    /// Variables belonging to this environment.
    pub variables: Vec<EnvVariable>,
}

/// Workspace configuration loaded from `.workspace.json`.
#[derive(JsObject)]
pub struct WorkspaceConfig {
    /// Optional workspace display name.
    pub name: Option<String>,
    /// Name of the currently active environment.
    pub active: Option<String>,
    /// Available environments.
    pub environments: Vec<WorkspaceEnvironment>,
}

/// A JSON syntax error reported by `Server.validateJson`.
#[derive(JsObject)]
pub struct JsonError {
    /// 1-based line number where the error occurred.
    pub line: u32,
    /// 1-based column number where the error occurred.
    pub column: u32,
    /// Human-readable syntax error description.
    pub message: String,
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
        blocking(move || workspace::read_dir_nodes(Path::new(&path)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Reads and parses a `.http` or `.rest` file into an `HttpRequest`.
    pub async fn read_request(path: String) -> Result<HttpRequest, String> {
        blocking(move || http_file::read_and_parse_request(Path::new(&path)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Creates a new subdirectory under `parent_path` and returns its `WorkspaceNode`.
    pub async fn create_dir(parent_path: String, name: String) -> Result<WorkspaceNode, String> {
        blocking(move || workspace::create_dir_entry(Path::new(&parent_path), &name))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Creates a new `.http` (or `.rest`) request file under `parent_path` and returns its `WorkspaceNode`.
    pub async fn create_request(
        parent_path: String,
        name: String,
    ) -> Result<WorkspaceNode, String> {
        blocking(move || workspace::create_request_entry(Path::new(&parent_path), &name))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Serializes `request` in `.http` format and writes it to `path`.
    pub async fn save_request(path: String, request: HttpRequest) -> Result<(), String> {
        blocking(move || http_file::save_request_file(Path::new(&path), &request))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Renames a directory or request file and returns its updated `WorkspaceNode`.
    pub async fn rename_entry(path: String, new_name: String) -> Result<WorkspaceNode, String> {
        blocking(move || workspace::rename_fs_entry(Path::new(&path), &new_name))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Clones a request file in the same directory with `new_name` and returns its new `WorkspaceNode`.
    pub async fn clone_request(path: String, new_name: String) -> Result<WorkspaceNode, String> {
        blocking(move || workspace::clone_request_entry(Path::new(&path), &new_name))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Moves a file or directory at `src_path` into `target_dir` and returns its updated `WorkspaceNode`.
    pub async fn move_entry(
        src_path: String,
        target_dir: String,
    ) -> Result<WorkspaceNode, String> {
        blocking(move || workspace::move_fs_entry(Path::new(&src_path), Path::new(&target_dir)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Deletes a file or directory (recursively) at `path`.
    pub async fn delete_entry(path: String) -> Result<(), String> {
        blocking(move || workspace::delete_fs_entry(Path::new(&path)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Reads `.workspace.json` from `workspace_path`, returning `null` if the file does not exist.
    pub async fn read_workspace_config(
        workspace_path: String,
    ) -> Result<Option<WorkspaceConfig>, String> {
        blocking(move || config::read_workspace_config_file(Path::new(&workspace_path)))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Updates the `"active"` environment in `<workspace_path>/.workspace.json`.
    pub async fn set_active_environment(
        workspace_path: String,
        active: String,
    ) -> Result<(), String> {
        blocking(move || config::update_active_environment(Path::new(&workspace_path), &active))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Saves workspace environments and active environment name to `<workspace_path>/.workspace.json`.
    pub async fn save_workspace_environments(
        workspace_path: String,
        environments: Vec<WorkspaceEnvironment>,
        active: Option<String>,
    ) -> Result<WorkspaceConfig, String> {
        blocking(move || {
            config::save_workspace_environments(
                Path::new(&workspace_path),
                &environments,
                active.as_deref(),
            )
        })
        .await
        .map_err(|err| err.to_string())?
    }

    /// Sends an HTTP request and resolves with its status, timing, headers, and body.
    pub async fn send_request(request: HttpRequest) -> Result<HttpResponse, String> {
        let url = request.url.trim().to_string();
        if url.is_empty() {
            return Err("URL is empty".to_string());
        }

        let method = request.method.trim().to_ascii_uppercase();
        let headers = request
            .headers
            .into_iter()
            .filter(|h| !h.key.trim().is_empty())
            .map(|h| (h.key.trim().to_string(), h.value))
            .collect();
        let body = if request.body.is_empty() {
            HttpBody::Empty
        } else {
            HttpBody::Bytes(request.body.into_bytes())
        };

        let core_req = nsh_core::platform::HttpRequest {
            method: if method.is_empty() {
                "GET".to_string()
            } else {
                method
            },
            url,
            headers,
            body,
            follow_redirects: true,
            cache: HttpCache::default(),
        };

        let started = Instant::now();
        let res = fetch(core_req).await.map_err(|err| err.to_string())?;
        let duration_ms = started.elapsed().as_millis().min(u32::MAX as u128) as u32;

        let body = res.text();
        let size_bytes = body.len().min(u32::MAX as usize) as u32;

        Ok(HttpResponse {
            status: res.status(),
            ok: res.ok(),
            duration_ms,
            size_bytes,
            headers: res
                .head
                .headers
                .iter()
                .map(|(k, v)| HttpHeader {
                    key: k.clone(),
                    value: v.clone(),
                })
                .collect(),
            body,
        })
    }

    /// Validates JSON text (treating `{{var}}` placeholders as valid tokens) and returns
    /// the first syntax error with 1-based line and column, or `null` if valid.
    pub fn validate_json(content: String) -> Option<JsonError> {
        json_lint::validate_json(&content)
    }
}
