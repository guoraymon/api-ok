import { signal, View } from "nsh";
import { Editor, type EditorProps } from "nsh/base";
import {
  getVarDecorations,
  resolveVarHover,
  VarHoverOverlay,
  type VarHoverState,
} from "./VarInput";

export interface VarEditorProps
  extends Omit<EditorProps, "value" | "onChange" | "decorations"> {
  value: string;
  onChange: (value: string) => void;
  vars?: Record<string, string>;
}

export function VarEditor(props: VarEditorProps) {
  const hoverState = signal<VarHoverState | null>(null);

  return (
    <View class="flex-1">
      <Editor
        {...props}
        value={props.value}
        onChange={({ value }) => {
          hoverState.set(null);
          props.onChange(value);
        }}
        decorations={getVarDecorations(props.value, props.vars ?? {})}
        onHover={(event) => {
          hoverState.set(resolveVarHover(props.value, props.vars ?? {}, event));
          props.onHover?.(event);
        }}
        onHoverEnd={() => {
          hoverState.set(null);
          props.onHoverEnd?.();
        }}
        style={props.style ?? { flex: 1 }}
      />
      {hoverState() ? <VarHoverOverlay state={hoverState()!} /> : null}
    </View>
  );
}
