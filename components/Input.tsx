import { Input as BaseInput, type InputProps } from "nsh/base";

const baseClass = "h-8 px-3 text-sm text-foreground bg-control rounded-(--radius-control)";

export function Input(props: InputProps) {
    const { class: className = "", ...rest } = props;

    return (
        <BaseInput {...rest} class={`${baseClass} ${className}`} />
    );
}