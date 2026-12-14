import { computed, Scroll, signal, Text, View } from "nsh";
import type { EditorDiagnostic } from "nsh/base";
import { Server, type HttpHeader, type JsonError } from "api-ok-native";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { Tab, Tabs } from "../ui/Tabs";
import { VarEditor } from "../ui/VarEditor";
import { VarInput } from "../ui/VarInput";

const HTTP_METHOD_ITEMS = [
  { value: "GET", title: "GET" },
  { value: "POST", title: "POST" },
  { value: "PUT", title: "PUT" },
  { value: "PATCH", title: "PATCH" },
  { value: "DELETE", title: "DELETE" },
];

export interface RequestBarProps {
  method: string;
  url: string;
  envVars?: Record<string, string>;
  sending: boolean;
  canSave: boolean;
  dirty: boolean;
  saving: boolean;
  onMethodChange: (method: string) => void;
  onUrlChange: (url: string) => void;
  onSave: () => void;
  onSend: () => void;
}

export function RequestBar(props: RequestBarProps) {
  return (
    <View class="flex-row items-center gap-2 p-2 bg-panel border-b border-divider">
      <Select
        items={HTTP_METHOD_ITEMS}
        value={props.method}
        onChange={({ value }) => {
          if (value) props.onMethodChange(value);
        }}
        accessibilityLabel="HTTP Method"
        triggerClass="w-24"
      />

      <VarInput
        class="flex-1"
        value={props.url}
        vars={props.envVars}
        placeholder="https://api.example.com/..."
        onChange={(value) => props.onUrlChange(value)}
        accessibilityLabel="Request URL"
      />

      <Button
        variant="outline"
        disabled={!props.canSave || !props.dirty || props.saving}
        onPress={props.onSave}
      >
        <Text>{props.saving ? "Saving..." : props.dirty ? "Save *" : "Save"}</Text>
      </Button>

      <Button variant="primary" disabled={props.sending} onPress={props.onSend}>
        <Text>{props.sending ? "Sending..." : "Send"}</Text>
      </Button>
    </View>
  );
}

export interface RequestPanelProps {
  headers: HttpHeader[];
  body: string;
  envVars?: Record<string, string>;
  onHeadersChange: (headers: HttpHeader[]) => void;
  onBodyChange: (body: string) => void;
}

export function RequestPanel(props: RequestPanelProps) {
  const activeTab = signal<"body" | "headers">("body");
  const jsonError = computed<JsonError | null>(() => Server.validateJson(props.body));
  const bodyDiagnostics = computed<EditorDiagnostic[]>(() => {
    const err = jsonError();
    if (!err) return [];
    const line = Math.max(0, err.line - 1);
    const col = Math.max(0, err.column - 1);
    return [
      {
        range: {
          start: { line, column: col },
          end: { line, column: col + 1 },
        },
        severity: "error",
        message: err.message,
        source: "json",
      },
    ];
  });

  const updateHeader = (index: number, patch: Partial<HttpHeader>) => {
    props.onHeadersChange(
      props.headers.map((h, i) => (i === index ? { ...h, ...patch } : h))
    );
  };

  const removeHeader = (index: number) => {
    props.onHeadersChange(props.headers.filter((_, i) => i !== index));
  };

  const addHeader = () => {
    props.onHeadersChange([...props.headers, { key: "", value: "" }]);
  };

  return (
    <View class="flex-1 bg-panel">
      <Tabs
        accessibilityLabel="Request sections"
        class="px-2 border-b border-divider"
      >
        <Tab
          selected={activeTab() === "body"}
          onPress={() => activeTab.set("body")}
        >
          <Text class="text-xs font-medium text-muted-foreground group-selected:text-foreground">
            Body
          </Text>
        </Tab>
        <Tab
          selected={activeTab() === "headers"}
          onPress={() => activeTab.set("headers")}
        >
          <Text class="text-xs font-medium text-muted-foreground group-selected:text-foreground">
            {props.headers.length > 0 ? `Headers (${props.headers.length})` : "Headers"}
          </Text>
        </Tab>
      </Tabs>

      {activeTab() === "body" ? (
        <View class="flex-1">
          <VarEditor
            language="json"
            value={props.body}
            vars={props.envVars}
            diagnostics={bodyDiagnostics()}
            onChange={(value) => props.onBodyChange(value)}
            accessibilityLabel="Request Body"
          />
          {jsonError() ? (
            <View class="px-2.5 py-1 border-t border-divider bg-destructive/10">
              <Text class="text-xs text-destructive line-clamp-1">
                {`Line ${jsonError()!.line}, Col ${jsonError()!.column}: ${jsonError()!.message}`}
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <Scroll class="flex-1 p-2">
          <View class="gap-1.5">
            {props.headers.map((header, index) => (
              <View class="flex-row items-center gap-1.5">
                <VarInput
                  class="flex-1"
                  placeholder="Header name"
                  value={header.key}
                  vars={props.envVars}
                  onChange={(value) => updateHeader(index, { key: value })}
                />
                <VarInput
                  class="flex-1"
                  placeholder="Value"
                  value={header.value}
                  vars={props.envVars}
                  onChange={(value) => updateHeader(index, { value })}
                />
                <Button variant="ghost" class="px-2" onPress={() => removeHeader(index)}>
                  <Text class="text-xs text-muted-foreground">×</Text>
                </Button>
              </View>
            ))}
            <View class="flex-row pt-1">
              <Button variant="outline" class="h-7 px-2.5" onPress={addHeader}>
                <Text class="text-xs">+ Add Header</Text>
              </Button>
            </View>
          </View>
        </Scroll>
      )}
    </View>
  );
}
