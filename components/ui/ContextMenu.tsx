import {
  ContextMenu as BaseContextMenu,
  Menu as BaseMenu,
  MenuItem as BaseMenuItem,
  MenuSeparator as BaseMenuSeparator,
  Submenu as BaseSubmenu,
  type ContextMenuProps,
  type MenuItemProps,
  type MenuProps,
  type MenuSeparatorProps,
  type SubmenuProps,
} from "nsh/base";

const popupClass =
  "min-w-44 p-1 bg-panel border border-border rounded-(--radius-panel) shadow-lg";

const itemClass =
  "flex-row items-center h-7 px-2.5 text-sm text-foreground rounded-(--radius-item) hover:bg-hover active:bg-active disabled:opacity-50 data-destructive:text-destructive data-destructive:hover:bg-destructive/10";

const separatorClass = "h-px my-1 bg-divider";

export function ContextMenu(props: ContextMenuProps) {
  return (
    <BaseContextMenu
      {...props}
      popupClass={`${popupClass} ${props.popupClass ?? ""}`}
    />
  );
}

export function Menu(props: MenuProps) {
  return (
    <BaseMenu
      {...props}
      popupClass={`${popupClass} ${props.popupClass ?? ""}`}
    />
  );
}

export function Submenu(props: SubmenuProps) {
  return <BaseSubmenu {...props} />;
}

export function MenuItem(props: MenuItemProps) {
  return (
    <BaseMenuItem
      {...props}
      class={`${itemClass} ${props.class ?? ""}`}
    />
  );
}

export function MenuSeparator(props: MenuSeparatorProps) {
  return (
    <BaseMenuSeparator
      {...props}
      class={`${separatorClass} ${props.class ?? ""}`}
    />
  );
}
