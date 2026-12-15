import { effect, type InputRef, keymap, Scroll, signal, Text, View, WebView } from "nsh";
import { Editor, type EditorRef, type EditorSearchResult } from "nsh/base";
import type { HttpResponse } from "api-ok-native";
import { EditorFindBar } from "../ui/EditorFindBar";
import { Select } from "../ui/Select";
import { Tab, Tabs } from "../ui/Tabs";

export interface ResponsePanelProps {
  response: HttpResponse | null;
  error: string | null;
  sending: boolean;
}

type BodyViewMode = "json" | "html" | "text";

const VIEW_MODE_ITEMS: { value: BodyViewMode; title: string }[] = [
  { value: "json", title: "JSON" },
  { value: "html", title: "HTML" },
  { value: "text", title: "Text" },
];

function detectViewMode(response: HttpResponse): BodyViewMode {
  const contentType =
    response.headers
      .find((h) => h.key.toLowerCase() === "content-type")
      ?.value.toLowerCase() ?? "";
  if (contentType.includes("json")) return "json";
  if (contentType.includes("text/html")) return "html";
  return "text";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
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
  const viewMode = signal<BodyViewMode>("json");
  const webViewError = signal<string | null>(null);
  const findOpen = signal(false);
  const findQuery = signal("");
  const searchResult = signal<EditorSearchResult | null>(null);

  let editorRef: EditorRef | null = null;
  let findInputRef: InputRef | null = null;

  const canFind = () =>
    Boolean(
      props.response &&
        !props.sending &&
        !props.error &&
        activeTab() === "body" &&
        viewMode() !== "html",
    );

  const openFind = () => {
    if (!canFind()) return;
    findOpen.set(true);
    findInputRef?.focus();
  };

  const closeFind = () => {
    findOpen.set(false);
    searchResult.set(null);
    editorRef?.focus();
  };

  keymap.bind("mod+f", openFind, { when: "always", overFocused: true });

  effect(() => {
    const res = props.response;
    webViewError.set(null);
    findOpen.set(false);
    searchResult.set(null);
    if (res) {
      viewMode.set(detectViewMode(res));
    }
  });

  const handleViewModeChange = (event: { value: string | null }) => {
    const value = event.value;
    if (value === "json" || value === "html" || value === "text") {
      webViewError.set(null);
      if (value === "html") {
        findOpen.set(false);
        searchResult.set(null);
      }
      viewMode.set(value);
    }
  };

  return (
    <View class="flex-1 bg-panel">
      <View class="flex-row items-center justify-between px-2 border-b border-divider">
        <Tabs accessibilityLabel="Response sections">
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
              {props.response && props.response.headers.length > 0
                ? `Headers (${props.response.headers.length})`
                : "Headers"}
            </Text>
          </Tab>
        </Tabs>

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
            <Text class="text-xs text-muted-foreground">
              {formatBytes(props.response.sizeBytes)}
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
        <View class="flex-1">
          <View class="flex-row items-center px-2 py-1.5 border-b border-divider">
            <Select
              value={viewMode()}
              items={VIEW_MODE_ITEMS}
              onChange={handleViewModeChange}
              triggerClass="h-6 px-2 min-w-20"
            />
          </View>

          {viewMode() === "html" ? (
            webViewError() ? (
              <View class="flex-1 p-3">
                <Text class="text-sm text-destructive">{webViewError()}</Text>
              </View>
            ) : (
              <WebView
                html={props.response.body}
                style={{ flex: 1 }}
                onError={(e) => webViewError.set(e.message || "Failed to render HTML preview")}
              />
            )
          ) : (
            <View class="relative flex-1">
              <EditorFindBar
                open={findOpen()}
                query={findQuery()}
                result={searchResult()}
                inputRef={(ref) => {
                  findInputRef = ref;
                }}
                onQueryChange={(q) => findQuery.set(q)}
                onFindNext={() => editorRef?.run("findNext")}
                onFindPrevious={() => editorRef?.run("findPrevious")}
                onClose={closeFind}
              />
              {viewMode() === "json" ? (
                <Editor
                  ref={(ref) => {
                    editorRef = ref;
                  }}
                  value={formatBody(props.response.body)}
                  language="json"
                  readOnly
                  search={findOpen() && findQuery() ? { query: findQuery() } : null}
                  onSearchChange={(e) => searchResult.set(e.result)}
                  style={{ flex: 1 }}
                />
              ) : (
                <Editor
                  ref={(ref) => {
                    editorRef = ref;
                  }}
                  value={props.response.body}
                  readOnly
                  search={findOpen() && findQuery() ? { query: findQuery() } : null}
                  onSearchChange={(e) => searchResult.set(e.result)}
                  style={{ flex: 1 }}
                />
              )}
            </View>
          )}
        </View>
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
