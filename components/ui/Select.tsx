import { Text, View } from "nsh";
import { Select as BaseSelect, type SelectProps } from "nsh/base";

const defaultPopupClass =
  "bg-panel border border-border rounded-(--radius-control) shadow-md";
const defaultListClass = "p-1 gap-0.5";
const defaultItemClass =
  "h-7 px-2.5 flex-row items-center rounded-(--radius-item) text-xs font-medium text-foreground focus:bg-hover selected:bg-selected selected:text-primary-text";

export function Select(props: SelectProps & { triggerClass?: string }) {
  const selectedTitle = () => {
    const items = props.items ?? [];
    const found = items.find((item) => item.value === props.value);
    return found?.title ?? props.placeholder ?? "";
  };

  return (
    <BaseSelect
      {...props}
      popupClass={props.popupClass ?? defaultPopupClass}
      listClass={props.listClass ?? defaultListClass}
      itemClass={props.itemClass ?? defaultItemClass}
      trigger={
        props.trigger ?? (
          <View
            class={`h-8 px-2.5 flex-row items-center justify-between gap-2 bg-control border border-border rounded-(--radius-control) hover:bg-hover ${props.triggerClass ?? ""}`}
          >
            <Text class="text-xs font-semibold text-foreground">{selectedTitle()}</Text>
            <Text class="text-xs text-muted-foreground">▾</Text>
          </View>
        )
      }
    />
  );
}
