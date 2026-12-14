import { View } from "nsh";
import { Editor, type EditorDecoration } from "nsh/base";

const VAR_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g;

export function getVarDecorations(
  text: string,
  vars: Record<string, string>
): EditorDecoration[] {
  const decorations: EditorDecoration[] = [];
  const lines = text.split("\n");

  for (let line = 0; line < lines.length; line++) {
    const lineText = lines[line];
    VAR_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = VAR_PATTERN.exec(lineText)) !== null) {
      const key = match[1];
      const defined = Object.prototype.hasOwnProperty.call(vars, key);
      decorations.push({
        range: {
          start: { line, column: match.index },
          end: { line, column: match.index + match[0].length },
        },
        class: defined
          ? "text-primary bg-selected font-semibold"
          : "text-destructive bg-destructive/15 font-semibold",
      });
    }
  }

  return decorations;
}

export interface VarInputProps {
  value: string;
  onChange: (value: string) => void;
  vars?: Record<string, string>;
  placeholder?: string;
  class?: string;
  accessibilityLabel?: string;
}

export function VarInput(props: VarInputProps) {
  return (
    <View
      class={`h-8 justify-center bg-control border border-border rounded-(--radius-control) overflow-hidden px-1 ${props.class ?? ""}`}
    >
      <Editor
        value={props.value}
        placeholder={props.placeholder}
        onChange={({ value }) => {
          props.onChange(value.replace(/[\r\n]+/g, ""));
        }}
        decorations={getVarDecorations(props.value, props.vars ?? {})}
        highlighting={false}
        lineNumbers={false}
        folding={false}
        activeLine={false}
        indentGuides={false}
        autoClose={false}
        autoIndent={false}
        scrollBeyondLastLine={false}
        minRows={1}
        maxRows={1}
        fontSize={13}
        lineHeight={24}
        accessibilityLabel={props.accessibilityLabel}
        classes={{
          content: "bg-transparent",
        }}
      />
    </View>
  );
}
