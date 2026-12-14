import { Button as BaseButton, type ButtonProps } from "nsh/base";

const baseClass = "flex-row items-center justify-center h-8 px-3 text-sm rounded-(--radius-control)"

const variants = {
    default:
        "bg-control text-foreground hover:bg-hover active:bg-active",

    primary:
        "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",

    outline:
        "bg-transparent border border-border text-foreground hover:bg-hover active:bg-active",

    ghost:
        "bg-transparent text-foreground hover:bg-hover active:bg-active",

    destructive:
        "bg-destructive text-destructive-foreground hover:opacity-90 active:opacity-80",
};

export function Button(props: ButtonProps & { variant?: keyof typeof variants; }) {
    const { variant = "default", class: className = "", ...rest } = props;

    return (
        <BaseButton {...rest} class={`${baseClass} ${variants[variant]} ${className}`} />
    )
}