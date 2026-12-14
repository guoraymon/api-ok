import { mount, signal, Storage, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import {
  Server,
  type HttpHeader,
  type HttpResponse,
  type WorkspaceConfig,
  type WorkspaceNode,
} from "api-ok-native";
import { Button } from "./components/ui/Button";
import { Select } from "./components/ui/Select";
import { RequestBar, RequestPanel } from "./components/features/RequestPanel";
import { ResponsePanel } from "./components/features/ResponsePanel";
import { WorkspaceTree } from "./components/features/WorkspaceTree";
import { ResizablePanel, ResizablePanelGroup, type TreeItem } from "nsh/base";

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

function interpolateVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match
  );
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
  const dirty = signal(false);
  const saving = signal(false);
  const sending = signal(false);
  const response = signal<HttpResponse | null>(null);
  const requestError = signal<string | null>(null);

  const loadWorkspace = async (path: string) => {
    workspacePath.set(path);
    workspaceConfig.set(null);
    activeEnv.set(null);
    expanded.set([]);
    selected.set(null);
    activeRequestPath.set(null);
    dirty.set(false);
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

  const onOpenWorkspace = async () => {
    const path = await Server.pickWorkspace();
    if (!path) return;
    await Storage.setItem("workspace-path", path);
    await loadWorkspace(path);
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

  const onSelectNode = async (id: string) => {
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
      dirty.set(false);
      response.set(null);
      requestError.set(null);
    } catch (err) {
      requestError.set(err instanceof Error ? err.message : String(err));
    }
  };

  Storage.getItem("workspace-path").then((value) => {
    if (value) {
      void loadWorkspace(value);
    }
  });

  const markDirty = () => {
    if (activeRequestPath()) {
      dirty.set(true);
    }
  };

  const onSave = async () => {
    const path = activeRequestPath();
    if (!path || saving()) return;
    saving.set(true);
    requestError.set(null);
    try {
      await Server.saveRequest(path, {
        method: method(),
        url: url(),
        headers: headers(),
        body: body(),
      });
      dirty.set(false);
    } catch (err) {
      requestError.set(err instanceof Error ? err.message : String(err));
    } finally {
      saving.set(false);
    }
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

        {(workspaceConfig()?.environments.length ?? 0) > 0 ? (
          <View class="px-2 py-1.5 border-b border-divider">
            <Select
              items={(workspaceConfig()?.environments ?? []).map((env) => ({
                value: env.name,
                title: env.name,
              }))}
              value={activeEnv() ?? undefined}
              placeholder="Select environment"
              onChange={({ value }) => {
                if (value) {
                  void onSelectEnv(value);
                }
              }}
              accessibilityLabel="Active environment"
              triggerClass="w-full"
            />
          </View>
        ) : null}

        <WorkspaceTree
          items={treeItems()}
          expanded={expanded()}
          selected={selected()}
          onExpandedChange={(ids) => expanded.set(ids)}
          onExpand={(id) => { void onExpandDir(id); }}
          onSelectedChange={(id) => { void onSelectNode(id); }}
        />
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
            markDirty();
          }}
          onUrlChange={(v) => {
            url.set(v);
            markDirty();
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
                markDirty();
              }}
              onBodyChange={(v) => {
                body.set(v);
                markDirty();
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
    </View>
  );
}

mount(() => <Window id="main">{App}</Window>);
