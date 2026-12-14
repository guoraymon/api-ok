import { Button as BaseButton, type ButtonProps } from "nsh/base";

const baseClass =
  "flex-row items-center justify-center h-8 px-3 text-sm rounded-(--radius-control) disabled:opacity-45";

const variants = {
  default:
    "bg-control text-foreground hover:bg-hover active:bg-active disabled:hover:bg-control disabled:active:bg-control",
  primary:
    "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active disabled:hover:bg-primary disabled:active:bg-primary",
  outline:
    "bg-transparent border border-border text-foreground hover:bg-hover active:bg-active disabled:bg-control disabled:border-divider disabled:text-disabled-foreground disabled:hover:bg-control disabled:active:bg-control",
  ghost:
    "bg-transparent text-foreground hover:bg-hover active:bg-active disabled:text-disabled-foreground disabled:hover:bg-transparent disabled:active:bg-transparent",
  destructive:
    "bg-destructive text-destructive-foreground hover:opacity-90 active:opacity-80 disabled:hover:opacity-45 disabled:active:opacity-45",
};

export function Button(props: ButtonProps & { variant?: keyof typeof variants }) {
  return (
    <BaseButton
      {...props}
      class={`${baseClass} ${variants[props.variant ?? "default"]} ${props.class ?? ""}`}
    />
  );
}
