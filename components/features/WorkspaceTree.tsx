import { Text, View } from "nsh";
import { Tree, type TreeEntry, type TreeItem } from "nsh/base";
import { ContextMenu, MenuItem, MenuSeparator } from "../ui/ContextMenu";

export interface WorkspaceTreeProps {
  items: TreeItem[];
  expanded: string[];
  selected: string | null;
  onExpandedChange: (expanded: string[]) => void;
  onExpand: (id: string) => void;
  onSelectedChange: (id: string) => void;
  onAction?: (id: string) => void;
  onNewRequest?: (parentDir: string) => void;
  onNewFolder?: (parentDir: string) => void;
  onClone?: (entry: TreeEntry) => void;
  onMove?: (entry: TreeEntry) => void;
  onRename?: (entry: TreeEntry) => void;
  onDelete?: (entry: TreeEntry) => void;
}

export function WorkspaceTree(props: WorkspaceTreeProps) {
  return (
    <Tree
      class="flex-1"
      listClass="p-1.5 gap-0.5"
      items={props.items}
      expanded={props.expanded}
      selected={props.selected}
      onExpandedChange={({ expanded }) => props.onExpandedChange(expanded)}
      onExpand={({ id }) => props.onExpand(id)}
      onSelectedChange={({ selected }) => props.onSelectedChange(selected)}
      onAction={({ id }) => props.onAction?.(id)}
      itemClass="group justify-center h-7 rounded-(--radius-item) text-foreground hover:bg-hover selected:bg-selected focus-visible:outline-1 focus-visible:outline-primary"
      accessibilityLabel="Workspace files"
      empty={
        <View class="flex-1 items-center justify-center p-4">
          <Text class="text-xs text-muted-foreground">No workspace open</Text>
        </View>
      }
      renderItem={(entry: TreeEntry) => (
        <ContextMenu
          class="w-full flex-1 h-full"
          trigger={
            <View
              class="w-full flex-1 h-full flex-row items-center gap-1.5 pr-2"
              style={{ paddingLeft: 8 + entry.depth * 14 }}
            >
              <View class="w-3.5 items-center justify-center">
                {entry.folder ? (
                  <Text class="text-xs text-muted-foreground group-aria-expanded:rotate-90">
                    ▸
                  </Text>
                ) : null}
              </View>
              <Text class="flex-1 text-sm text-foreground truncate">
                {entry.label}
              </Text>
            </View>
          }
        >
          {entry.folder ? (
            <>
              <MenuItem onSelect={() => props.onNewRequest?.(entry.id)}>
                <Text class="text-sm">New Request</Text>
              </MenuItem>
              <MenuItem onSelect={() => props.onNewFolder?.(entry.id)}>
                <Text class="text-sm">New Folder</Text>
              </MenuItem>
              <MenuSeparator />
            </>
          ) : (
            <MenuItem onSelect={() => props.onClone?.(entry)}>
              <Text class="text-sm">Clone</Text>
            </MenuItem>
          )}
          <MenuItem onSelect={() => props.onMove?.(entry)}>
            <Text class="text-sm">Move to...</Text>
          </MenuItem>
          <MenuItem onSelect={() => props.onRename?.(entry)}>
            <Text class="text-sm">Rename</Text>
          </MenuItem>
          <MenuItem destructive onSelect={() => props.onDelete?.(entry)}>
            <Text class="text-sm">Delete</Text>
          </MenuItem>
        </ContextMenu>
      )}
    />
  );
}
