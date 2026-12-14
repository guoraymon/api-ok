import { mount, signal, Storage, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Server, type HttpHeader, type HttpResponse, type WorkspaceNode } from "api-ok-native";
import { Button } from "./components/ui/Button";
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

function App() {
  const workspacePath = signal<string | null>(null);
  const treeItems = signal<TreeItem[]>([]);
  const expanded = signal<string[]>([]);
  const selected = signal<string | null>(null);
  const loadedDirs = new Set<string>();

  const method = signal("GET");
  const url = signal("");
  const headers = signal<HttpHeader[]>([]);
  const body = signal("");
  const sending = signal(false);
  const response = signal<HttpResponse | null>(null);
  const requestError = signal<string | null>(null);

  const loadWorkspace = async (path: string) => {
    workspacePath.set(path);
    expanded.set([]);
    selected.set(null);
    loadedDirs.clear();
    try {
      const nodes = await Server.listDir(path);
      loadedDirs.add(path);
      treeItems.set(toTreeItems(nodes));
    } catch {
      treeItems.set([]);
    }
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
      method.set(req.method);
      url.set(req.url);
      headers.set(req.headers);
      body.set(req.body);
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

  const onSend = async () => {
    sending.set(true);
    requestError.set(null);
    try {
      const res = await Server.sendRequest({
        method: method(),
        url: url(),
        headers: headers(),
        body: body(),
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
        <View class="flex-row items-center justify-between px-3 py-2 border-b border-divider">
          <Text class="text-sm font-medium text-foreground">Workspace</Text>
          <Button variant="ghost" onPress={onOpenWorkspace}>
            <Text>Open</Text>
          </Button>
        </View>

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
          sending={sending()}
          onMethodChange={(v) => method.set(v)}
          onUrlChange={(v) => url.set(v)}
          onSend={() => { void onSend(); }}
        />

        <ResizablePanelGroup class="flex-1" axis="horizontal" handleClass="bg-border group-hover:bg-primary">
          <ResizablePanel size={380} minSize={260}>
            <RequestPanel
              headers={headers()}
              body={body()}
              onHeadersChange={(v) => headers.set(v)}
              onBodyChange={(v) => body.set(v)}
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
