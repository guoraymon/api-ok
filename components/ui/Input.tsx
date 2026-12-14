import { Input as BaseInput, type InputProps } from "nsh/base";

const baseClass = "h-8 px-3 text-sm text-foreground bg-control rounded-(--radius-control)";

export function Input(props: InputProps) {
  return (
    <BaseInput
      {...props}
      class={`${baseClass} ${props.class ?? ""}`}
    />
  );
}
