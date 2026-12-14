# api-ok Project Rules

## NSH TSX & UI Conventions
- **Never destructure `props` in component bodies** (e.g. avoid `const { class: c, ...rest } = props`). NSH components run once; destructuring captures a static snapshot and breaks signal reactivity. Always spread `{...props}` directly in JSX and read `props.xxx` inside JSX or closures.
- **Component separation**:
  - Put reusable styled UI primitives wrapping `nsh/base` in `components/ui/` (`Button`, `Input`, `Select`, `Tabs`, etc.).
  - Put business/feature components in `components/features/` (`WorkspaceTree`, `RequestPanel`, `ResponsePanel`, etc.).
- **Prefer semantic `nsh/base` components**: Use `Select`, `Tabs`/`Tab`, `Tree`, `ResizablePanelGroup`, etc., wrapped in `components/ui/` rather than rebuilding them from raw `Button`/`View`.
- **Verify with `nsh check`** after TSX or Rust interface changes.

## Rust Native Extension (`ext/api-ok-native`)
- **Filesystem IO**: Run synchronous `std::fs` work inside `nsh_core::blocking(...)` so it does not block the NSH engine thread; do not add `tokio::fs` for simple directory reads.
- **HTTP requests**: Reuse `nsh_core::fetch` rather than adding extra HTTP client crates unless required.
- **Workspace tree rules**: Ignore `.git` directories, keep only `.http` and `.rest` files, keep full paths in `id`, and hide file extensions (`file_stem`) in `label`.

## Workflow & Commits
- Implement multi-part features **step by step**, strictly following this loop for every step: **present plan for the current step → wait for user confirmation → implement → wait for user review → commit → then present the next step's plan**. Do not propose or start the next step until the current step is reviewed and committed.
- After every `git commit`, report the commit hash and commit message.
