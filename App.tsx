import { computed, mount, signal, Storage, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import {
  Server,
  type HttpHeader,
  type HttpResponse,
  type WorkspaceConfig,
  type WorkspaceEnvironment,
  type WorkspaceNode,
} from "api-ok-native";
import { Button } from "./components/ui/Button";
import { ContextMenu, MenuItem } from "./components/ui/ContextMenu";
import { Dialog } from "./components/ui/Dialog";
import { Input } from "./components/ui/Input";
import { Select } from "./components/ui/Select";
import { EnvManagerDialog } from "./components/features/EnvManagerDialog";
import { MoveEntryDialog, type MoveEntryTarget } from "./components/features/MoveEntryDialog";
import { RequestBar, RequestPanel } from "./components/features/RequestPanel";
import { ResponsePanel } from "./components/features/ResponsePanel";
import { WorkspaceTree } from "./components/features/WorkspaceTree";
import { ResizablePanel, ResizablePanelGroup, type TreeEntry, type TreeItem } from "nsh/base";

function toTreeItems(nodes: WorkspaceNode[]): TreeItem[] {
  return nodes.map((node) => ({
    id: node.id,
    label: node.label,
    children: node.children ? toTreeItems(node.children) : undefined,
    expandable: node.expandable ?? undefined,
  }));
}

function setNodeChildren(items: TreeItem[], targetId: string, children: TreeItem[]): TreeItem[] {
  return items.map((item) => {
    if (item.id === targetId) {
      return { ...item, children };
    }
    if (item.children) {
      return { ...item, children: setNodeChildren(item.children, targetId, children) };
    }
    return item;
  });
}

function findNode(items: TreeItem[], targetId: string): TreeItem | null {
  for (const item of items) {
    if (item.id === targetId) return item;
    if (item.children) {
      const found = findNode(item.children, targetId);
      if (found) return found;
    }
  }
  return null;
}

function getParentDir(filePath: string, fallback: string): string {
  const sepIndex = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  if (sepIndex <= 0) return fallback;
  return filePath.slice(0, sepIndex);
}

function isSameOrDescendant(path: string, target: string): boolean {
  return path === target || path.startsWith(`${target}\\`) || path.startsWith(`${target}/`);
}

function replacePathPrefix(path: string, oldPrefix: string, newPrefix: string): string {
  if (path === oldPrefix) return newPrefix;
  if (path.startsWith(`${oldPrefix}\\`) || path.startsWith(`${oldPrefix}/`)) {
    return `${newPrefix}${path.slice(oldPrefix.length)}`;
  }
  return path;
}

const MANAGE_ENV_VALUE = "__manage_environments__";

type WorkspaceDialog =
  | { kind: "create"; mode: "request" | "folder"; parentDir: string }
  | { kind: "clone"; id: string; label: string }
  | { kind: "rename"; id: string; label: string; isFolder: boolean }
  | { kind: "delete"; id: string; label: string; isFolder: boolean };

type PendingUnsavedAction =
  | { kind: "select-node"; id: string }
  | { kind: "open-workspace" };

function interpolateVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match
  );
}

function getDialogTitle(d: WorkspaceDialog | null): string {
  if (!d) return "";
  if (d.kind === "create") return d.mode === "folder" ? "New Folder" : "New Request";
  if (d.kind === "clone") return "Clone Request";
  if (d.kind === "rename") return `Rename ${d.isFolder ? "Folder" : "Request"}`;
  return `Delete ${d.isFolder ? "Folder" : "Request"}`;
}

function getDialogDeleteMessage(d: WorkspaceDialog | null): string {
  if (!d || d.kind !== "delete") return "";
  return `Are you sure you want to delete "${d.label}"?${
    d.isFolder ? " All files inside will be removed." : ""
  }`;
}

function getDialogPlaceholder(d: WorkspaceDialog | null): string {
  if (d?.kind === "create" && d.mode === "folder") return "Folder name";
  return "Name";
}

function serializeRequestSnapshot(
  method: string,
  url: string,
  headers: HttpHeader[],
  body: string
): string {
  return JSON.stringify({
    method,
    url,
    headers: headers.map((h) => [h.key, h.value]),
    body,
  });
}

function App() {
  const workspacePath = signal<string | null>(null);
  const workspaceConfig = signal<WorkspaceConfig | null>(null);
  const activeEnv = signal<string | null>(null);
  const treeItems = signal<TreeItem[]>([]);
  const expanded = signal<string[]>([]);
  const selected = signal<string | null>(null);
  const loadedDirs = new Set<string>();

  const method = signal("GET");
  const url = signal("");
  const headers = signal<HttpHeader[]>([]);
  const body = signal("");
  const activeRequestPath = signal<string | null>(null);
  const savedSnapshot = signal<string | null>(null);
  const dirty = computed(() => {
    if (!activeRequestPath()) return false;
    const saved = savedSnapshot();
    if (saved === null) return false;
    return serializeRequestSnapshot(method(), url(), headers(), body()) !== saved;
  });
  const saving = signal(false);
  const sending = signal(false);
  const response = signal<HttpResponse | null>(null);
  const requestError = signal<string | null>(null);
  const pendingUnsavedAction = signal<PendingUnsavedAction | null>(null);

  const dialog = signal<WorkspaceDialog | null>(null);
  const dialogInput = signal("");
  const dialogError = signal<string | null>(null);
  const dialogSubmitting = signal(false);
  const envManagerOpen = signal(false);
  const moveTarget = signal<MoveEntryTarget | null>(null);

  const loadWorkspace = async (path: string) => {
    workspacePath.set(path);
    workspaceConfig.set(null);
    activeEnv.set(null);
    expanded.set([]);
    selected.set(null);
    activeRequestPath.set(null);
    savedSnapshot.set(null);
    dialog.set(null);
    dialogInput.set("");
    dialogError.set(null);
    envManagerOpen.set(false);
    moveTarget.set(null);
    loadedDirs.clear();
    try {
      const [nodes, config] = await Promise.all([
        Server.listDir(path),
        Server.readWorkspaceConfig(path).catch(() => null),
      ]);
      loadedDirs.add(path);
      treeItems.set(toTreeItems(nodes));
      workspaceConfig.set(config);
      if (config && config.environments.length > 0) {
        const matched = config.environments.find((e) => e.name === config.active);
        activeEnv.set(matched ? matched.name : config.environments[0].name);
      }
    } catch {
      treeItems.set([]);
    }
  };

  const onSelectEnv = async (envName: string) => {
    activeEnv.set(envName);
    const path = workspacePath();
    if (!path) return;
    try {
      await Server.setActiveEnvironment(path, envName);
    } catch {
      // Keep UI selection even if persisting fails.
    }
  };

  const onSaveEnvironments = async (
    environments: WorkspaceEnvironment[],
    nextActive: string | null
  ) => {
    const path = workspacePath();
    if (!path) return;
    const saved = await Server.saveWorkspaceEnvironments(
      path,
      environments,
      nextActive ?? undefined
    );
    workspaceConfig.set(saved);
    if (saved.environments.length === 0) {
      activeEnv.set(null);
    } else {
      const matched = saved.environments.find((e) => e.name === saved.active);
      activeEnv.set(matched ? matched.name : saved.environments[0].name);
    }
  };

  const activeEnvVars = (): Record<string, string> => {
    const config = workspaceConfig();
    const current = activeEnv();
    if (!config || !current) return {};
    const env = config.environments.find((e) => e.name === current);
    if (!env) return {};
    const vars: Record<string, string> = {};
    for (const v of env.variables) {
      vars[v.key] = v.value;
    }
    return vars;
  };

  const openWorkspaceDirect = async () => {
    const path = await Server.pickWorkspace();
    if (!path) return;
    await Storage.setItem("workspace-path", path);
    await loadWorkspace(path);
  };

  const onOpenWorkspace = async () => {
    if (dirty()) {
      pendingUnsavedAction.set({ kind: "open-workspace" });
      return;
    }
    await openWorkspaceDirect();
  };

  const onExpandDir = async (id: string) => {
    if (loadedDirs.has(id)) return;
    loadedDirs.add(id);
    try {
      const nodes = await Server.listDir(id);
      treeItems.update((items) => setNodeChildren(items, id, toTreeItems(nodes)));
    } catch {
      loadedDirs.delete(id);
    }
  };

  const mergeTreeChildren = (prev: TreeItem[], next: TreeItem[]): TreeItem[] => {
    const prevById = new Map<string, TreeItem[]>();
    for (const item of prev) {
      if (item.children) {
        prevById.set(item.id, item.children);
      }
    }
    return next.map((item) => {
      const existing = prevById.get(item.id);
      return existing ? { ...item, children: existing } : item;
    });
  };

  const findNodeChildren = (items: TreeItem[], dirPath: string): TreeItem[] => {
    for (const item of items) {
      if (item.id === dirPath) return item.children ?? [];
      if (item.children) {
        const found = findNodeChildren(item.children, dirPath);
        if (found.length > 0) return found;
      }
    }
    return [];
  };

  const refreshDir = async (dirPath: string) => {
    const root = workspacePath();
    if (!root) return;
    const nodes = await Server.listDir(dirPath);
    const nextItems = toTreeItems(nodes);
    loadedDirs.add(dirPath);
    if (dirPath === root) {
      treeItems.update((prev) => mergeTreeChildren(prev, nextItems));
    } else {
      treeItems.update((prev) => {
        const existing = findNodeChildren(prev, dirPath);
        return setNodeChildren(prev, dirPath, mergeTreeChildren(existing, nextItems));
      });
      if (!expanded().includes(dirPath)) {
        expanded.update((ids) => [...ids, dirPath]);
      }
    }
  };

  const openCreateDialog = (mode: "request" | "folder", parentDir: string) => {
    dialog.set({ kind: "create", mode, parentDir });
    dialogInput.set("");
    dialogError.set(null);
  };

  const openCloneDialog = (entry: TreeEntry) => {
    if (entry.folder) return;
    dialog.set({ kind: "clone", id: entry.id, label: entry.label });
    dialogInput.set(`${entry.label}-copy`);
    dialogError.set(null);
  };

  const openRenameDialog = (entry: TreeEntry) => {
    dialog.set({
      kind: "rename",
      id: entry.id,
      label: entry.label,
      isFolder: entry.folder,
    });
    dialogInput.set(entry.label);
    dialogError.set(null);
  };

  const openDeleteDialog = (entry: TreeEntry) => {
    dialog.set({
      kind: "delete",
      id: entry.id,
      label: entry.label,
      isFolder: entry.folder,
    });
    dialogInput.set("");
    dialogError.set(null);
  };

  const openMoveDialog = (entry: TreeEntry) => {
    moveTarget.set({
      id: entry.id,
      label: entry.label,
      isFolder: entry.folder,
    });
  };

  const onConfirmMove = async (targetDir: string) => {
    const target = moveTarget();
    const root = workspacePath();
    if (!target || !root) return;

    const moved = await Server.moveEntry(target.id, targetDir);
    const sourceParent = getParentDir(target.id, root);

    if (target.isFolder) {
      expanded.update((ids) =>
        ids.map((id) => replacePathPrefix(id, target.id, moved.id))
      );
      for (const dir of Array.from(loadedDirs)) {
        if (isSameOrDescendant(dir, target.id)) {
          loadedDirs.delete(dir);
        }
      }
    }

    const curSelected = selected();
    if (curSelected && isSameOrDescendant(curSelected, target.id)) {
      selected.set(replacePathPrefix(curSelected, target.id, moved.id));
    }

    const curActive = activeRequestPath();
    if (curActive && isSameOrDescendant(curActive, target.id)) {
      activeRequestPath.set(replacePathPrefix(curActive, target.id, moved.id));
    }

    await refreshDir(sourceParent);
    if (targetDir !== sourceParent) {
      await refreshDir(targetDir);
      if (targetDir !== root && !expanded().includes(targetDir)) {
        expanded.update((ids) => [...ids, targetDir]);
      }
    }
    moveTarget.set(null);
  };

  const closeDialog = () => {
    if (dialogSubmitting()) return;
    dialog.set(null);
    dialogInput.set("");
    dialogError.set(null);
  };

  const onConfirmDialog = async () => {
    const current = dialog();
    const root = workspacePath();
    if (!current || !root || dialogSubmitting()) return;

    dialogSubmitting.set(true);
    dialogError.set(null);
    try {
      if (current.kind === "create") {
        const created =
          current.mode === "folder"
            ? await Server.createDir(current.parentDir, dialogInput())
            : await Server.createRequest(current.parentDir, dialogInput());
        await refreshDir(current.parentDir);
        dialog.set(null);
        if (current.mode === "request") {
          await onSelectNode(created.id);
        } else {
          selected.set(created.id);
        }
      } else if (current.kind === "clone") {
        const cloned = await Server.cloneRequest(current.id, dialogInput());
        await refreshDir(getParentDir(current.id, root));
        dialog.set(null);
        await onSelectNode(cloned.id);
      } else if (current.kind === "rename") {
        const renamed = await Server.renameEntry(current.id, dialogInput());
        const parentDir = getParentDir(current.id, root);
        if (current.isFolder) {
          expanded.update((ids) =>
            ids.map((id) => replacePathPrefix(id, current.id, renamed.id))
          );
          for (const dir of Array.from(loadedDirs)) {
            if (isSameOrDescendant(dir, current.id)) {
              loadedDirs.delete(dir);
            }
          }
        }
        const curSelected = selected();
        if (curSelected && isSameOrDescendant(curSelected, current.id)) {
          selected.set(replacePathPrefix(curSelected, current.id, renamed.id));
        }
        const curActive = activeRequestPath();
        if (curActive && isSameOrDescendant(curActive, current.id)) {
          activeRequestPath.set(replacePathPrefix(curActive, current.id, renamed.id));
        }
        await refreshDir(parentDir);
        dialog.set(null);
      } else if (current.kind === "delete") {
        await Server.deleteEntry(current.id);
        const parentDir = getParentDir(current.id, root);
        expanded.update((ids) =>
          ids.filter((id) => !isSameOrDescendant(id, current.id))
        );
        for (const dir of Array.from(loadedDirs)) {
          if (isSameOrDescendant(dir, current.id)) {
            loadedDirs.delete(dir);
          }
        }
        const curSelected = selected();
        if (curSelected && isSameOrDescendant(curSelected, current.id)) {
          selected.set(null);
        }
        const curActive = activeRequestPath();
        if (curActive && isSameOrDescendant(curActive, current.id)) {
          activeRequestPath.set(null);
          method.set("GET");
          url.set("");
          headers.set([]);
          body.set("");
          savedSnapshot.set(null);
          response.set(null);
        }
        await refreshDir(parentDir);
        dialog.set(null);
      }
    } catch (err) {
      dialogError.set(err instanceof Error ? err.message : String(err));
    } finally {
      dialogSubmitting.set(false);
    }
  };

  const selectNodeDirect = async (id: string) => {
    selected.set(id);
    const node = findNode(treeItems(), id);
    if (!node || node.expandable || node.children) return;
    try {
      const req = await Server.readRequest(id);
      activeRequestPath.set(id);
      method.set(req.method);
      url.set(req.url);
      headers.set(req.headers);
      body.set(req.body);
      savedSnapshot.set(serializeRequestSnapshot(req.method, req.url, req.headers, req.body));
      response.set(null);
      requestError.set(null);
    } catch (err) {
      requestError.set(err instanceof Error ? err.message : String(err));
    }
  };

  const onSelectNode = async (id: string) => {
    const node = findNode(treeItems(), id);
    if (!node || node.expandable || node.children) {
      selected.set(id);
      return;
    }
    if (id === activeRequestPath()) {
      selected.set(id);
      return;
    }
    if (dirty()) {
      pendingUnsavedAction.set({ kind: "select-node", id });
      return;
    }
    await selectNodeDirect(id);
  };

  Storage.getItem("workspace-path").then((value) => {
    if (value) {
      void loadWorkspace(value);
    }
  });

  const onSave = async () => {
    const path = activeRequestPath();
    if (!path || saving()) return;
    saving.set(true);
    requestError.set(null);
    try {
      const currentMethod = method();
      const currentUrl = url();
      const currentHeaders = headers();
      const currentBody = body();
      await Server.saveRequest(path, {
        method: currentMethod,
        url: currentUrl,
        headers: currentHeaders,
        body: currentBody,
      });
      savedSnapshot.set(
        serializeRequestSnapshot(currentMethod, currentUrl, currentHeaders, currentBody)
      );
    } catch (err) {
      requestError.set(err instanceof Error ? err.message : String(err));
    } finally {
      saving.set(false);
    }
  };

  const runPendingUnsavedAction = async (action: PendingUnsavedAction) => {
    if (action.kind === "select-node") {
      await selectNodeDirect(action.id);
    } else {
      await openWorkspaceDirect();
    }
  };

  const onCancelUnsaved = () => {
    pendingUnsavedAction.set(null);
  };

  const onDiscardUnsaved = async () => {
    const action = pendingUnsavedAction();
    if (!action) return;
    pendingUnsavedAction.set(null);
    await runPendingUnsavedAction(action);
  };

  const onSend = async () => {
    sending.set(true);
    requestError.set(null);
    try {
      const vars = activeEnvVars();
      const res = await Server.sendRequest({
        method: method(),
        url: interpolateVars(url(), vars),
        headers: headers().map((h) => ({
          key: interpolateVars(h.key, vars),
          value: interpolateVars(h.value, vars),
        })),
        body: interpolateVars(body(), vars),
      });
      response.set(res);
    } catch (err) {
      response.set(null);
      requestError.set(err instanceof Error ? err.message : String(err));
    } finally {
      sending.set(false);
    }
  };

  return (
    <View
      class="flex-1 flex-row bg-background"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingRight: "env(safe-area-inset-right)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
      }}
    >
      <View class="w-64 bg-panel border-r border-border">
        <View class="flex-row items-center justify-between gap-2 px-3 py-2 border-b border-divider">
          <Text class="flex-1 text-sm font-medium text-foreground truncate">
            {workspaceConfig()?.name || "Workspace"}
          </Text>
          <Button variant="ghost" onPress={onOpenWorkspace}>
            <Text>Open</Text>
          </Button>
        </View>

        {workspacePath() ? (
          <View class="px-2 py-1.5 border-b border-divider">
            <Select
              items={[
                ...(workspaceConfig()?.environments ?? []).map((env) => ({
                  value: env.name,
                  title: env.name,
                })),
                {
                  value: MANAGE_ENV_VALUE,
                  title: "Manage Environments...",
                },
              ]}
              value={activeEnv() ?? undefined}
              placeholder={
                (workspaceConfig()?.environments.length ?? 0) > 0
                  ? "Select environment"
                  : "No environment"
              }
              onChange={({ value }) => {
                if (!value) return;
                if (value === MANAGE_ENV_VALUE) {
                  envManagerOpen.set(true);
                  return;
                }
                void onSelectEnv(value);
              }}
              accessibilityLabel="Active environment"
              triggerClass="w-full"
            />
          </View>
        ) : null}

        <ContextMenu
          class="flex-1"
          disabled={!workspacePath()}
          trigger={
            <View class="flex-1">
              <WorkspaceTree
                items={treeItems()}
                expanded={expanded()}
                selected={selected()}
                onExpandedChange={(ids) => expanded.set(ids)}
                onExpand={(id) => { void onExpandDir(id); }}
                onSelectedChange={(id) => { void onSelectNode(id); }}
                onNewRequest={(dir) => openCreateDialog("request", dir)}
                onNewFolder={(dir) => openCreateDialog("folder", dir)}
                onClone={openCloneDialog}
                onMove={openMoveDialog}
                onRename={openRenameDialog}
                onDelete={openDeleteDialog}
              />
            </View>
          }
        >
          <MenuItem
            onSelect={() => {
              const root = workspacePath();
              if (root) openCreateDialog("request", root);
            }}
          >
            <Text class="text-sm">New Request</Text>
          </MenuItem>
          <MenuItem
            onSelect={() => {
              const root = workspacePath();
              if (root) openCreateDialog("folder", root);
            }}
          >
            <Text class="text-sm">New Folder</Text>
          </MenuItem>
        </ContextMenu>
      </View>

      <View class="flex-1">
        <RequestBar
          method={method()}
          url={url()}
          envVars={activeEnvVars()}
          sending={sending()}
          canSave={activeRequestPath() !== null}
          dirty={dirty()}
          saving={saving()}
          onMethodChange={(v) => {
            method.set(v);
          }}
          onUrlChange={(v) => {
            url.set(v);
          }}
          onSave={() => { void onSave(); }}
          onSend={() => { void onSend(); }}
        />

        <ResizablePanelGroup class="flex-1" axis="horizontal" handleClass="bg-border group-hover:bg-primary">
          <ResizablePanel size={380} minSize={260}>
            <RequestPanel
              headers={headers()}
              body={body()}
              envVars={activeEnvVars()}
              onHeadersChange={(v) => {
                headers.set(v);
              }}
              onBodyChange={(v) => {
                body.set(v);
              }}
            />
          </ResizablePanel>
          <ResizablePanel minSize={320}>
            <ResponsePanel
              response={response()}
              error={requestError()}
              sending={sending()}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </View>

      <Dialog
        open={dialog() !== null}
        role={dialog()?.kind === "delete" ? "alertdialog" : "dialog"}
        accessibilityLabel={getDialogTitle(dialog())}
        onOpenChange={({ open }) => {
          if (!open) closeDialog();
        }}
      >
        {dialog() ? (
          <View class="gap-3">
            <Text class="text-base font-medium text-foreground">
              {getDialogTitle(dialog())}
            </Text>

            {dialog()?.kind === "delete" ? (
              <Text class="text-sm text-muted-foreground">
                {getDialogDeleteMessage(dialog())}
              </Text>
            ) : (
              <Input
                value={dialogInput()}
                placeholder={getDialogPlaceholder(dialog())}
                onChange={({ value }) => dialogInput.set(value)}
                onSubmit={() => { void onConfirmDialog(); }}
                accessibilityLabel="Entry name"
              />
            )}

            {dialogError() ? (
              <Text class="text-xs text-destructive">{dialogError()}</Text>
            ) : null}

            <View class="flex-row items-center justify-end gap-2 pt-1">
              <Button variant="ghost" disabled={dialogSubmitting()} onPress={closeDialog}>
                <Text>Cancel</Text>
              </Button>
              <Button
                variant={dialog()?.kind === "delete" ? "destructive" : "primary"}
                disabled={dialogSubmitting()}
                onPress={() => { void onConfirmDialog(); }}
              >
                <Text>
                  {dialogSubmitting()
                    ? "Working..."
                    : dialog()?.kind === "create"
                      ? "Create"
                      : dialog()?.kind === "clone"
                        ? "Clone"
                        : dialog()?.kind === "rename"
                          ? "Rename"
                          : "Delete"}
                </Text>
              </Button>
            </View>
          </View>
        ) : null}
      </Dialog>

      <EnvManagerDialog
        open={envManagerOpen()}
        environments={workspaceConfig()?.environments ?? []}
        activeEnv={activeEnv()}
        onClose={() => envManagerOpen.set(false)}
        onSave={onSaveEnvironments}
      />

      <MoveEntryDialog
        open={moveTarget() !== null}
        workspaceRoot={workspacePath()}
        entry={moveTarget()}
        onClose={() => moveTarget.set(null)}
        onConfirm={onConfirmMove}
      />

      <Dialog
        open={pendingUnsavedAction() !== null}
        onClose={onCancelUnsaved}
      >
        <View class="gap-3">
          <Text class="text-sm font-semibold text-foreground">
            Unsaved Changes
          </Text>
          <Text class="text-xs text-muted-foreground">
            You have unsaved changes in the current request. Discard them and continue?
          </Text>
          <View class="flex-row items-center justify-end gap-2 pt-1">
            <Button variant="ghost" onPress={onCancelUnsaved}>
              <Text>Cancel</Text>
            </Button>
            <Button
              variant="destructive"
              onPress={() => { void onDiscardUnsaved(); }}
            >
              <Text>Discard</Text>
            </Button>
          </View>
        </View>
      </Dialog>
    </View>
  );
}

mount(() => (
  <Window
    id="main"
    title="api-ok"
    defaultSize={{ width: 1280, height: 800 }}
    minSize={{ width: 900, height: 600 }}
    defaultPosition="center"
    restoreBounds
  >
    {App}
  </Window>
));
