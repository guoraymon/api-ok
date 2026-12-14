use std::{fs::OpenOptions, io::Write, path::Path};

use crate::WorkspaceNode;

const IGNORED_DIRS: &[&str] = &[".git"];
const ALLOWED_EXTENSIONS: &[&str] = &["http", "rest"];

fn is_allowed_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ALLOWED_EXTENSIONS.iter().any(|a| ext.eq_ignore_ascii_case(a)))
        .unwrap_or(false)
}

fn validate_entry_name(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Name cannot be empty".to_string());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Invalid name".to_string());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains('\0') {
        return Err("Name cannot contain path separators".to_string());
    }
    Ok(trimmed)
}

fn resolve_request_filename(name: &str, default_ext: &str) -> Result<String, String> {
    let trimmed = validate_entry_name(name)?;
    let path = Path::new(trimmed);
    let file_name = if is_allowed_file(path) {
        trimmed.to_string()
    } else {
        format!("{trimmed}.{default_ext}")
    };
    let stem = Path::new(&file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("");
    if stem.is_empty() {
        return Err("Request name cannot be empty".to_string());
    }
    Ok(file_name)
}

pub(crate) fn read_dir_nodes(dir: &Path) -> Result<Vec<WorkspaceNode>, String> {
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

pub(crate) fn create_dir_entry(parent: &Path, name: &str) -> Result<WorkspaceNode, String> {
    let trimmed = validate_entry_name(name)?;
    if IGNORED_DIRS.contains(&trimmed) {
        return Err(format!("Directory name '{trimmed}' is not allowed"));
    }
    let target = parent.join(trimmed);
    std::fs::create_dir(&target).map_err(|err| err.to_string())?;
    Ok(WorkspaceNode {
        id: target.to_string_lossy().into_owned(),
        label: trimmed.to_string(),
        children: Some(Vec::new()),
        expandable: Some(true),
    })
}

pub(crate) fn create_request_entry(parent: &Path, name: &str) -> Result<WorkspaceNode, String> {
    let file_name = resolve_request_filename(name, "http")?;
    let target = parent.join(&file_name);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|err| err.to_string())?;
    file.write_all(b"GET https://example.com\n")
        .map_err(|err| err.to_string())?;

    let label = target
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or(file_name);

    Ok(WorkspaceNode {
        id: target.to_string_lossy().into_owned(),
        label,
        children: None,
        expandable: None,
    })
}

pub(crate) fn rename_fs_entry(src: &Path, new_name: &str) -> Result<WorkspaceNode, String> {
    let meta = std::fs::metadata(src).map_err(|err| err.to_string())?;
    let is_dir = meta.is_dir();

    let final_name = if is_dir {
        let trimmed = validate_entry_name(new_name)?;
        if IGNORED_DIRS.contains(&trimmed) {
            return Err(format!("Directory name '{trimmed}' is not allowed"));
        }
        trimmed.to_string()
    } else {
        let current_ext = src
            .extension()
            .and_then(|e| e.to_str())
            .filter(|e| ALLOWED_EXTENSIONS.iter().any(|a| e.eq_ignore_ascii_case(a)))
            .unwrap_or("http");
        resolve_request_filename(new_name, current_ext)?
    };

    let parent = src
        .parent()
        .ok_or_else(|| "Cannot rename root path".to_string())?;
    let dest = parent.join(&final_name);

    if dest != src {
        let is_case_only_rename = src
            .file_name()
            .and_then(|n| n.to_str())
            .map(|old| old.eq_ignore_ascii_case(&final_name))
            .unwrap_or(false);
        if dest.exists() && !is_case_only_rename {
            return Err("Target already exists".to_string());
        }
        std::fs::rename(src, &dest).map_err(|err| err.to_string())?;
    }

    let label = if is_dir {
        final_name
    } else {
        dest.file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or(final_name)
    };

    Ok(WorkspaceNode {
        id: dest.to_string_lossy().into_owned(),
        label,
        children: None,
        expandable: if is_dir { Some(true) } else { None },
    })
}

pub(crate) fn clone_request_entry(src: &Path, new_name: &str) -> Result<WorkspaceNode, String> {
    let meta = std::fs::metadata(src).map_err(|err| err.to_string())?;
    if meta.is_dir() {
        return Err("Cannot clone a directory".to_string());
    }

    let parent = src
        .parent()
        .ok_or_else(|| "Cannot determine parent directory".to_string())?;
    let current_ext = src
        .extension()
        .and_then(|e| e.to_str())
        .filter(|e| ALLOWED_EXTENSIONS.iter().any(|a| e.eq_ignore_ascii_case(a)))
        .unwrap_or("http");
    let file_name = resolve_request_filename(new_name, current_ext)?;
    let dest = parent.join(&file_name);

    if dest.exists() {
        return Err("Target already exists".to_string());
    }

    std::fs::copy(src, &dest).map_err(|err| err.to_string())?;

    let label = dest
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or(file_name);

    Ok(WorkspaceNode {
        id: dest.to_string_lossy().into_owned(),
        label,
        children: None,
        expandable: None,
    })
}

pub(crate) fn delete_fs_entry(target: &Path) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(target).map_err(|err| err.to_string())?;
    if meta.is_dir() {
        std::fs::remove_dir_all(target).map_err(|err| err.to_string())
    } else {
        std::fs::remove_file(target).map_err(|err| err.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        http_file::{read_and_parse_request, save_request_file},
        HttpRequest,
    };

    #[test]
    fn crud_dir_and_request_lifecycle() {
        let base = std::env::temp_dir().join(format!("api-ok-crud-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();

        // Create directory
        let dir_node = create_dir_entry(&base, "users").expect("create dir");
        assert_eq!(dir_node.label, "users");
        assert_eq!(dir_node.expandable, Some(true));
        assert!(Path::new(&dir_node.id).is_dir());

        // Create request (auto-appends .http)
        let req_node =
            create_request_entry(Path::new(&dir_node.id), "get-user").expect("create request");
        assert_eq!(req_node.label, "get-user");
        assert!(req_node.id.ends_with("get-user.http"));
        assert!(Path::new(&req_node.id).is_file());

        // Save request
        save_request_file(
            Path::new(&req_node.id),
            &HttpRequest {
                method: "DELETE".to_string(),
                url: "https://api.example.com/users/1".to_string(),
                headers: vec![],
                body: String::new(),
            },
        )
        .expect("save request");
        let loaded = read_and_parse_request(Path::new(&req_node.id)).expect("read saved");
        assert_eq!(loaded.method, "DELETE");
        assert_eq!(loaded.url, "https://api.example.com/users/1");

        // Rename request (preserves .http extension)
        let renamed_req =
            rename_fs_entry(Path::new(&req_node.id), "delete-user").expect("rename request");
        assert_eq!(renamed_req.label, "delete-user");
        assert!(renamed_req.id.ends_with("delete-user.http"));
        assert!(Path::new(&renamed_req.id).is_file());

        // Clone request with custom name (preserves content & .http extension)
        let cloned = clone_request_entry(Path::new(&renamed_req.id), "delete-user-copy")
            .expect("clone request");
        assert_eq!(cloned.label, "delete-user-copy");
        assert!(cloned.id.ends_with("delete-user-copy.http"));
        let cloned_loaded = read_and_parse_request(Path::new(&cloned.id)).expect("read cloned");
        assert_eq!(cloned_loaded.method, "DELETE");
        assert_eq!(cloned_loaded.url, "https://api.example.com/users/1");

        // Reject duplicate target name
        assert!(clone_request_entry(Path::new(&renamed_req.id), "delete-user-copy").is_err());

        // Delete request & directory
        delete_fs_entry(Path::new(&renamed_req.id)).expect("delete request");
        assert!(!Path::new(&renamed_req.id).exists());
        delete_fs_entry(Path::new(&dir_node.id)).expect("delete dir");
        assert!(!Path::new(&dir_node.id).exists());

        let _ = std::fs::remove_dir_all(&base);
    }
}
