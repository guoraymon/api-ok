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
