import {
  Tab as BaseTab,
  Tabs as BaseTabs,
  type TabProps,
  type TabsProps,
} from "nsh/base";

const tabsBaseClass = "flex-row items-center gap-1";
const tabsDefaultIndicatorClass = "bottom-0 h-[2px] bg-primary mx-1";
const tabBaseClass =
  "group h-9 px-2.5 flex-row items-center justify-center rounded-(--radius-item) hover:bg-hover";

export function Tabs(props: TabsProps) {
  return (
    <BaseTabs
      {...props}
      orientation={props.orientation ?? "horizontal"}
      class={`${tabsBaseClass} ${props.class ?? ""}`}
      indicatorClass={props.indicatorClass ?? tabsDefaultIndicatorClass}
    />
  );
}

export function Tab(props: TabProps) {
  return (
    <BaseTab
      {...props}
      class={`${tabBaseClass} ${props.class ?? ""}`}
    />
  );
}
