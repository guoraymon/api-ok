import { Text, View } from "nsh";
import { Select as BaseSelect, type SelectProps } from "nsh/base";

const defaultPopupClass =
  "bg-panel border border-border rounded-(--radius-control) shadow-md";
const defaultListClass = "p-1 gap-0.5";
const defaultItemClass =
  "h-7 px-2.5 flex-row items-center rounded-(--radius-item) text-xs font-medium text-foreground focus:bg-hover selected:bg-selected selected:text-primary-text";

export function Select(props: SelectProps & { triggerClass?: string }) {
  const {
    popupClass = defaultPopupClass,
    listClass = defaultListClass,
    itemClass = defaultItemClass,
    triggerClass = "",
    trigger,
    ...rest
  } = props;

  const selectedTitle = () => {
    const items = props.items ?? [];
    const found = items.find((item) => item.value === props.value);
    return found?.title ?? props.placeholder ?? "";
  };

  return (
    <BaseSelect
      {...rest}
      popupClass={popupClass}
      listClass={listClass}
      itemClass={itemClass}
      trigger={
        trigger ?? (
          <View
            class={`h-8 px-2.5 flex-row items-center justify-between gap-2 bg-control border border-border rounded-(--radius-control) hover:bg-hover ${triggerClass}`}
          >
            <Text class="text-xs font-semibold text-foreground">{selectedTitle()}</Text>
            <Text class="text-xs text-muted-foreground">▾</Text>
          </View>
        )
      }
    />
  );
}
