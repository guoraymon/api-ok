import { Overlay, signal, Text, View, type Bounds } from "nsh";
import { Editor, type EditorDecoration, type EditorHoverEvent } from "nsh/base";

const VAR_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g;

export interface VarHoverState {
  key: string;
  defined: boolean;
  value: string;
  anchor: Bounds;
}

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

export function resolveVarHover(
  text: string,
  vars: Record<string, string>,
  event: EditorHoverEvent
): VarHoverState | null {
  const lines = text.split("\n");
  const lineText = lines[event.position.line];
  if (lineText === undefined) return null;

  VAR_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = VAR_PATTERN.exec(lineText)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (event.position.column >= start && event.position.column <= end) {
      const key = match[1];
      const defined = Object.prototype.hasOwnProperty.call(vars, key);
      return {
        key,
        defined,
        value: defined ? vars[key] : "",
        anchor: event.pageBounds,
      };
    }
  }

  return null;
}

export function VarHoverOverlay(props: { state: VarHoverState }) {
  return (
    <Overlay
      anchor={props.state.anchor}
      placement="bottom"
      align="start"
      offset={6}
      margin={8}
      class="bg-panel border border-border rounded-(--radius-control) shadow-md px-2.5 py-1.5 max-w-80"
    >
      <View class="gap-0.5">
        <Text class="text-xs font-semibold text-primary">
          {`{{${props.state.key}}}`}
        </Text>
        <Text
          class={`text-xs ${
            props.state.defined ? "text-foreground" : "text-destructive"
          }`}
        >
          {props.state.defined
            ? props.state.value || "(empty)"
            : "Undefined variable"}
        </Text>
      </View>
    </Overlay>
  );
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
  const hoverState = signal<VarHoverState | null>(null);

  return (
    <View
      class={`h-8 justify-center bg-control border border-border rounded-(--radius-control) overflow-hidden px-1 ${props.class ?? ""}`}
    >
      <Editor
        value={props.value}
        placeholder={props.placeholder}
        onChange={({ value }) => {
          hoverState.set(null);
          props.onChange(value.replace(/[\r\n]+/g, ""));
        }}
        decorations={getVarDecorations(props.value, props.vars ?? {})}
        onHover={(event) => {
          hoverState.set(resolveVarHover(props.value, props.vars ?? {}, event));
        }}
        onHoverEnd={() => hoverState.set(null)}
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
      {hoverState() ? <VarHoverOverlay state={hoverState()!} /> : null}
    </View>
  );
}
