//! The app's Rust, an nshm of its own (`nsh.json` `"dependencies"`): what
//! `App.tsx` imports from `api-ok-native`. Their TypeScript declarations are
//! generated from these types into `.nsh/types/api-ok-native.d.ts`.

use nsh_core::{file_dialog::OpenDialog, prelude::*};

/// What the nshm exports to TSX, imported from `api-ok-native`.
#[native_module("api-ok-native")]
fn native(registry: &mut Registry) {
    registry.module::<Server>();
}

#[module]
pub struct Server;

#[module]
impl Server {
    pub async fn pick_paths() -> Result<String, String> {
        let paths = pick_paths(OpenDialog::files())
            .await
            .map_err(|err| err.to_string())?;

        let path = paths
            .and_then(|p| p.into_iter().next())
            .map(|p| p.to_string_lossy().into_owned())
            .ok_or_else(|| "no selection".to_string())?;

        Ok(path)
    }
}
