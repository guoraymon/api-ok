import { Editor, type EditorProps } from "nsh/base";
import { getVarDecorations } from "./VarInput";

export interface VarEditorProps
  extends Omit<EditorProps, "value" | "onChange" | "decorations"> {
  value: string;
  onChange: (value: string) => void;
  vars?: Record<string, string>;
}

export function VarEditor(props: VarEditorProps) {
  return (
    <Editor
      {...props}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      decorations={getVarDecorations(props.value, props.vars ?? {})}
      style={props.style ?? { flex: 1 }}
    />
  );
}
