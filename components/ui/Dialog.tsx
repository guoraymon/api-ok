import { Dialog as BaseDialog, type DialogProps } from "nsh/base";

const dialogClass =
  "m-auto w-96 p-4 bg-panel border border-border rounded-(--radius-panel) shadow-lg";

const backdropClass = "bg-black/40";

export function Dialog(props: DialogProps) {
  return (
    <BaseDialog
      {...props}
      class={`${dialogClass} ${props.class ?? ""}`}
      backdropClass={`${backdropClass} ${props.backdropClass ?? ""}`}
    />
  );
}
