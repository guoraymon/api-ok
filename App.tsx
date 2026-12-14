import { mount, signal, Storage, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Server } from "api-ok-native";
import { Button } from "./components/Button";
import { Input } from "./components/Input";
import { Editor, ResizablePanel, ResizablePanelGroup } from "nsh/base";

function App() {
  const workspace_path = signal<string | null>(null);

  Storage.getItem("workspace-path").then(value => workspace_path.set(value))

  const url = signal("");
  const body = signal("")
  const result = signal("");

  const onSend = async () => {
    const res = await fetch(url(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: body()
    });
    result.set(await res.text())
  }

  return (
    <View
      style={{
        flex: 1,
        paddingTop: "env(safe-area-inset-top)",
        paddingRight: "env(safe-area-inset-right)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
      }}
    >
      <View class="flex-row">
        <Text>Workspace</Text>
        <Button onPress={() => Server.pickPaths().then(value => {
          workspace_path.set(value);
          Storage.setItem("workspace-path", value);
        })}>
          <Text>Open</Text>
        </Button>
      </View>

      <View class="flex-1">
        <View class="flex-row">
          <Input value={url()} onChange={({ value }) => { url.set(value) }} />
          <Button onPress={onSend}>
            <Text>Send</Text>
          </Button>
        </View>

        <ResizablePanelGroup>
          <ResizablePanel>
            <Editor value={body()} onChange={({ value }) => { body.set(value) }} language="json" style={{ flex: 1 }} />
          </ResizablePanel>
          <ResizablePanel>
            <Editor value={result()} language="json" readOnly style={{ flex: 1 }} />
          </ResizablePanel>
        </ResizablePanelGroup>
      </View>
    </View>
  );
}

mount(() => <Window id="main">{App}</Window>);
