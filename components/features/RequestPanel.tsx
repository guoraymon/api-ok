import { Scroll, signal, Text, View } from "nsh";
import { Editor } from "nsh/base";
import type { HttpHeader } from "api-ok-native";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Tab, Tabs } from "../ui/Tabs";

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
        triggerClass="w-24"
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
