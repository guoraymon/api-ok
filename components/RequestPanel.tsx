import { Scroll, signal, Text, View } from "nsh";
import { Editor, Select } from "nsh/base";
import type { HttpHeader } from "api-ok-native";
import { Button } from "./Button";
import { Input } from "./Input";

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
  sending: boolean;
  onMethodChange: (method: string) => void;
  onUrlChange: (url: string) => void;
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
        popupClass="bg-panel border border-border rounded-(--radius-control) shadow-md"
        listClass="p-1 gap-0.5"
        itemClass="h-7 px-2.5 flex-row items-center rounded-(--radius-item) text-xs font-semibold text-foreground focus:bg-hover selected:bg-selected selected:text-primary-text"
        trigger={
          <View class="w-24 h-8 px-2.5 flex-row items-center justify-between bg-control border border-border rounded-(--radius-control) hover:bg-hover">
            <Text class="text-xs font-semibold text-primary-text">{props.method}</Text>
            <Text class="text-xs text-muted-foreground">▾</Text>
          </View>
        }
      />

      <Input
        class="flex-1"
        placeholder="https://api.example.com/..."
        value={props.url}
        onChange={({ value }) => props.onUrlChange(value)}
      />

      <Button variant="primary" disabled={props.sending} onPress={props.onSend}>
        <Text>{props.sending ? "Sending..." : "Send"}</Text>
      </Button>
    </View>
  );
}

export interface RequestPanelProps {
  headers: HttpHeader[];
  body: string;
  onHeadersChange: (headers: HttpHeader[]) => void;
  onBodyChange: (body: string) => void;
}

export function RequestPanel(props: RequestPanelProps) {
  const activeTab = signal<"body" | "headers">("body");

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
      <View class="flex-row items-center gap-1 px-2 py-1.5 border-b border-divider">
        <Button
          variant={activeTab() === "body" ? "default" : "ghost"}
          class="h-7 px-2.5"
          onPress={() => activeTab.set("body")}
        >
          <Text class="text-xs">Body</Text>
        </Button>
        <Button
          variant={activeTab() === "headers" ? "default" : "ghost"}
          class="h-7 px-2.5"
          onPress={() => activeTab.set("headers")}
        >
          <Text class="text-xs">
            {props.headers.length > 0 ? `Headers (${props.headers.length})` : "Headers"}
          </Text>
        </Button>
      </View>

      {activeTab() === "body" ? (
        <Editor
          value={props.body}
          onChange={({ value }) => props.onBodyChange(value)}
          language="json"
          style={{ flex: 1 }}
        />
      ) : (
        <Scroll class="flex-1 p-2">
          <View class="gap-1.5">
            {props.headers.map((header, index) => (
              <View class="flex-row items-center gap-1.5">
                <Input
                  class="flex-1"
                  placeholder="Header name"
                  value={header.key}
                  onChange={({ value }) => updateHeader(index, { key: value })}
                />
                <Input
                  class="flex-1"
                  placeholder="Value"
                  value={header.value}
                  onChange={({ value }) => updateHeader(index, { value })}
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
