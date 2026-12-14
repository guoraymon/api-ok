import { Text, View, effect, signal } from "nsh";
import { Tree, type TreeEntry, type TreeItem } from "nsh/base";
import { Server, type WorkspaceNode } from "api-ok-native";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

export interface MoveEntryTarget {
  id: string;
  label: string;
  isFolder: boolean;
}

export interface MoveEntryDialogProps {
  open: boolean;
  workspaceRoot: string | null;
  entry: MoveEntryTarget | null;
  onClose: () => void;
  onConfirm: (targetDir: string) => Promise<void>;
}

function toFolderItems(nodes: WorkspaceNode[], excludeFolderId: string | null): TreeItem[] {
  return nodes
    .filter((n) => n.expandable === true && n.id !== excludeFolderId)
    .map((n) => ({
      id: n.id,
      label: n.label,
      expandable: true,
    }));
}

function setFolderChildren(items: TreeItem[], dirId: string, children: TreeItem[]): TreeItem[] {
  return items.map((item) => {
    if (item.id === dirId) {
      return { ...item, children };
    }
    if (item.children) {
      return { ...item, children: setFolderChildren(item.children, dirId, children) };
    }
    return item;
  });
}

export function MoveEntryDialog(props: MoveEntryDialogProps) {
  const folderItems = signal<TreeItem[]>([]);
  const expanded = signal<string[]>([]);
  const selected = signal<string | null>(null);
  const error = signal<string | null>(null);
  const submitting = signal(false);
  const loadedDirs = new Set<string>();

  effect(() => {
    const isOpen = props.open;
    const root = props.workspaceRoot;
    const entry = props.entry;
    if (!isOpen || !root || !entry) return;

    loadedDirs.clear();
    error.set(null);
    selected.set(root);
    expanded.set([root]);
    folderItems.set([
      {
        id: root,
        label: "Root (/)",
        expandable: true,
        children: [],
      },
    ]);

    const excludeId = entry.isFolder ? entry.id : null;
    void Server.listDir(root)
      .then((nodes) => {
        loadedDirs.add(root);
        folderItems.set([
          {
            id: root,
            label: "Root (/)",
            expandable: true,
            children: toFolderItems(nodes, excludeId),
          },
        ]);
      })
      .catch((err) => {
        error.set(err instanceof Error ? err.message : String(err));
      });
  });

  const onExpandDir = async (dirId: string) => {
    if (loadedDirs.has(dirId)) return;
    loadedDirs.add(dirId);
    const excludeId = props.entry?.isFolder ? props.entry.id : null;
    try {
      const nodes = await Server.listDir(dirId);
      folderItems.update((items) =>
        setFolderChildren(items, dirId, toFolderItems(nodes, excludeId))
      );
    } catch (err) {
      loadedDirs.delete(dirId);
      error.set(err instanceof Error ? err.message : String(err));
    }
  };

  const onSubmit = async () => {
    const targetDir = selected();
    if (!targetDir || submitting()) return;
    submitting.set(true);
    error.set(null);
    try {
      await props.onConfirm(targetDir);
    } catch (err) {
      error.set(err instanceof Error ? err.message : String(err));
    } finally {
      submitting.set(false);
    }
  };

  return (
    <Dialog
      open={props.open}
      role="dialog"
      accessibilityLabel="Move entry"
      onOpenChange={({ open }) => {
        if (!open && !submitting()) props.onClose();
      }}
    >
      {props.entry ? (
        <View class="gap-3">
          <Text class="text-base font-medium text-foreground">
            {`Move "${props.entry.label}" to...`}
          </Text>

          <View class="h-60 rounded-(--radius-item) border border-border bg-background overflow-hidden">
            <Tree
              class="flex-1"
              listClass="p-1.5 gap-0.5"
              items={folderItems()}
              expanded={expanded()}
              selected={selected()}
              onExpandedChange={({ expanded: next }) => expanded.set(next)}
              onExpand={({ id }) => { void onExpandDir(id); }}
              onSelectedChange={({ selected: id }) => selected.set(id)}
              itemClass="group justify-center h-7 rounded-(--radius-item) text-foreground hover:bg-hover selected:bg-selected focus-visible:outline-1 focus-visible:outline-primary"
              accessibilityLabel="Target folder"
              renderItem={(entry: TreeEntry) => (
                <View
                  class="w-full flex-1 h-full flex-row items-center gap-1.5 pr-2"
                  style={{ paddingLeft: 8 + entry.depth * 14 }}
                >
                  <View class="w-3.5 items-center justify-center">
                    <Text class="text-xs text-muted-foreground group-aria-expanded:rotate-90">
                      ▸
                    </Text>
                  </View>
                  <Text class="flex-1 text-sm text-foreground truncate">
                    {entry.label}
                  </Text>
                </View>
              )}
            />
          </View>

          {error() ? (
            <Text class="text-xs text-destructive">{error()}</Text>
          ) : null}

          <View class="flex-row items-center justify-end gap-2 pt-1">
            <Button variant="ghost" disabled={submitting()} onPress={props.onClose}>
              <Text>Cancel</Text>
            </Button>
            <Button
              variant="primary"
              disabled={submitting() || !selected()}
              onPress={() => { void onSubmit(); }}
            >
              <Text>{submitting() ? "Moving..." : "Move"}</Text>
            </Button>
          </View>
        </View>
      ) : null}
    </Dialog>
  );
}
