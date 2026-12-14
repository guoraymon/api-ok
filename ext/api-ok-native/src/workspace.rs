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

pub(crate) fn move_fs_entry(src: &Path, target_dir: &Path) -> Result<WorkspaceNode, String> {
    let meta = std::fs::metadata(src).map_err(|err| err.to_string())?;
    let is_dir = meta.is_dir();

    let target_meta = std::fs::metadata(target_dir).map_err(|err| err.to_string())?;
    if !target_meta.is_dir() {
        return Err("Target must be a directory".to_string());
    }

    let file_name = src
        .file_name()
        .ok_or_else(|| "Cannot determine source name".to_string())?;
    let dest = target_dir.join(file_name);

    let same_location = match (std::fs::canonicalize(src), std::fs::canonicalize(target_dir)) {
        (Ok(canon_src), Ok(canon_target)) => {
            if is_dir && canon_target.starts_with(&canon_src) {
                return Err("Cannot move a directory into itself".to_string());
            }
            canon_src.parent().map(|p| p == canon_target).unwrap_or(false)
        }
        _ => dest == src,
    };

    if !same_location {
        if dest.exists() {
            return Err("Target already exists".to_string());
        }
        std::fs::rename(src, &dest).map_err(|err| err.to_string())?;
    }

    let final_path = if same_location { src } else { &dest };
    let label = if is_dir {
        file_name.to_string_lossy().into_owned()
    } else {
        final_path
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| file_name.to_string_lossy().into_owned())
    };

    Ok(WorkspaceNode {
        id: final_path.to_string_lossy().into_owned(),
        label,
        children: None,
        expandable: if is_dir { Some(true) } else { None },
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

    #[test]
    fn move_file_and_dir() {
        let base = std::env::temp_dir().join(format!("api-ok-move-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();

        let dir_a = create_dir_entry(&base, "folder-a").expect("create folder-a");
        let dir_b = create_dir_entry(&base, "folder-b").expect("create folder-b");
        let req = create_request_entry(Path::new(&dir_a.id), "ping").expect("create ping");

        // Move request from folder-a to folder-b
        let moved = move_fs_entry(Path::new(&req.id), Path::new(&dir_b.id)).expect("move to b");
        assert_eq!(moved.label, "ping");
        assert!(moved.id.ends_with("ping.http"));
        assert!(!Path::new(&req.id).exists());
        assert!(Path::new(&moved.id).is_file());

        // Move request to workspace root
        let moved_root = move_fs_entry(Path::new(&moved.id), &base).expect("move to root");
        assert_eq!(moved_root.label, "ping");
        assert!(Path::new(&moved_root.id).is_file());

        // Reject duplicate target name
        let dup = create_request_entry(Path::new(&dir_a.id), "ping").expect("create dup");
        assert!(move_fs_entry(Path::new(&dup.id), &base).is_err());

        // Reject moving directory into itself or its child
        let sub = create_dir_entry(Path::new(&dir_a.id), "sub").expect("create sub");
        assert!(move_fs_entry(Path::new(&dir_a.id), Path::new(&dir_a.id)).is_err());
        assert!(move_fs_entry(Path::new(&dir_a.id), Path::new(&sub.id)).is_err());

        // Move directory into another directory
        let moved_dir =
            move_fs_entry(Path::new(&dir_a.id), Path::new(&dir_b.id)).expect("move dir");
        assert_eq!(moved_dir.label, "folder-a");
        assert_eq!(moved_dir.expandable, Some(true));
        assert!(Path::new(&moved_dir.id).is_dir());

        let _ = std::fs::remove_dir_all(&base);
    }
}
