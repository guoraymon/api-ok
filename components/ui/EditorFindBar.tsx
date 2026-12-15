import { effect, type InputRef, keymap, Text, View } from "nsh";
import type { EditorSearchResult } from "nsh/base";
import { Button } from "./Button";
import { Input } from "./Input";

export interface EditorFindBarProps {
  open: boolean;
  query: string;
  result: EditorSearchResult | null;
  onQueryChange: (query: string) => void;
  onFindNext: () => void;
  onFindPrevious: () => void;
  onClose: () => void;
  inputRef?: (ref: InputRef) => void;
}

function formatMatchCount(query: string, result: EditorSearchResult | null): string {
  if (!query) return "";
  if (!result || result.count === 0) return "0/0";
  const current = result.current != null ? result.current + 1 : 0;
  return `${current}/${result.count}`;
}

export function EditorFindBar(props: EditorFindBarProps) {
  let unbindKeys: (() => void) | null = null;

  const bindInputKeys = () => {
    unbindKeys?.();
    unbindKeys = keymap.bind(
      {
        enter: () => props.onFindNext(),
        "shift+enter": () => props.onFindPrevious(),
        escape: () => props.onClose(),
      },
      { when: "always", overFocused: true },
    );
  };

  const unbindInputKeys = () => {
    unbindKeys?.();
    unbindKeys = null;
  };

  effect(() => {
    if (!props.open) {
      unbindInputKeys();
    }
  });

  return (
    <>
      {props.open ? (
        <View
          class="absolute top-2 right-3 flex-row items-center gap-1 px-2 py-1 bg-panel border border-border rounded-(--radius-control)"
          style={{ zIndex: 10 }}
        >
          <Input
            ref={(ref) => props.inputRef?.(ref)}
            value={props.query}
            placeholder="Find"
            autoFocus
            class="h-6 w-44 px-2 text-xs"
            onChange={(e) => props.onQueryChange(e.value)}
            onFocus={bindInputKeys}
            onBlur={unbindInputKeys}
          />

          <Text class="text-xs text-muted-foreground min-w-10 text-center">
            {formatMatchCount(props.query, props.result)}
          </Text>

          <Button
            variant="ghost"
            class="h-6 w-6 px-0 text-xs"
            disabled={!props.query || !props.result?.count}
            accessibilityLabel="Previous match"
            onPress={() => props.onFindPrevious()}
          >
            <Text class="text-xs text-foreground">↑</Text>
          </Button>

          <Button
            variant="ghost"
            class="h-6 w-6 px-0 text-xs"
            disabled={!props.query || !props.result?.count}
            accessibilityLabel="Next match"
            onPress={() => props.onFindNext()}
          >
            <Text class="text-xs text-foreground">↓</Text>
          </Button>

          <Button
            variant="ghost"
            class="h-6 w-6 px-0 text-xs"
            accessibilityLabel="Close find bar"
            onPress={() => props.onClose()}
          >
            <Text class="text-xs text-muted-foreground">×</Text>
          </Button>
        </View>
      ) : null}
    </>
  );
}
