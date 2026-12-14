import { Scroll, signal, Text, View } from "nsh";
import { Editor } from "nsh/base";
import type { HttpResponse } from "api-ok-native";
import { Button } from "./Button";

export interface ResponsePanelProps {
  response: HttpResponse | null;
  error: string | null;
  sending: boolean;
}

function formatBody(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return raw;
  }
}

export function ResponsePanel(props: ResponsePanelProps) {
  const activeTab = signal<"body" | "headers">("body");

  return (
    <View class="flex-1 bg-panel">
      <View class="flex-row items-center justify-between px-2 py-1.5 border-b border-divider">
        <View class="flex-row items-center gap-1">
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
              {props.response && props.response.headers.length > 0
                ? `Headers (${props.response.headers.length})`
                : "Headers"}
            </Text>
          </Button>
        </View>

        {props.response ? (
          <View class="flex-row items-center gap-3 pr-1">
            <Text
              class={`text-xs font-semibold ${
                props.response.ok ? "text-success" : "text-destructive"
              }`}
            >
              {String(props.response.status)}
            </Text>
            <Text class="text-xs text-muted-foreground">
              {`${props.response.durationMs} ms`}
            </Text>
          </View>
        ) : null}
      </View>

      {props.sending ? (
        <View class="flex-1 items-center justify-center p-4">
          <Text class="text-xs text-muted-foreground">Sending request...</Text>
        </View>
      ) : props.error ? (
        <View class="flex-1 p-3">
          <Text class="text-sm text-destructive">{props.error}</Text>
        </View>
      ) : !props.response ? (
        <View class="flex-1 items-center justify-center p-4">
          <Text class="text-xs text-muted-foreground">Send a request to see the response</Text>
        </View>
      ) : activeTab() === "body" ? (
        <Editor
          value={formatBody(props.response.body)}
          language="json"
          readOnly
          style={{ flex: 1 }}
        />
      ) : (
        <Scroll class="flex-1 p-2">
          <View class="gap-1">
            {props.response.headers.map((header) => (
              <View class="flex-row items-start gap-2 py-1 border-b border-divider">
                <Text class="w-40 text-xs font-medium text-muted-foreground">
                  {header.key}
                </Text>
                <Text class="flex-1 text-xs text-foreground">{header.value}</Text>
              </View>
            ))}
          </View>
        </Scroll>
      )}
    </View>
  );
}
