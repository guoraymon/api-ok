import { effect, Scroll, signal, Text, View } from "nsh";
import type { EnvVariable, WorkspaceEnvironment } from "api-ok-native";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Input } from "../ui/Input";

export interface EnvManagerDialogProps {
  open: boolean;
  environments: WorkspaceEnvironment[];
  activeEnv: string | null;
  onClose: () => void;
  onSave: (
    environments: WorkspaceEnvironment[],
    nextActive: string | null
  ) => Promise<void>;
}

interface DraftEnv {
  id: number;
  name: string;
  variables: EnvVariable[];
}

function makeUniqueName(base: string, existing: DraftEnv[]): string {
  const names = new Set(existing.map((e) => e.name.trim()));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

export function EnvManagerDialog(props: EnvManagerDialogProps) {
  let nextId = 1;
  const draftEnvs = signal<DraftEnv[]>([]);
  const selectedId = signal<number | null>(null);
  const activeDraftId = signal<number | null>(null);
  const saving = signal(false);
  const error = signal<string | null>(null);
  let wasOpen = false;

  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      const cloned: DraftEnv[] = props.environments.map((env) => ({
        id: nextId++,
        name: env.name,
        variables: env.variables.map((v) => ({ key: v.key, value: v.value })),
      }));
      draftEnvs.set(cloned);
      const matched = cloned.find((e) => e.name === props.activeEnv);
      const initial = matched ?? cloned[0] ?? null;
      selectedId.set(initial ? initial.id : null);
      activeDraftId.set(matched ? matched.id : null);
      error.set(null);
      saving.set(false);
    }
    wasOpen = isOpen;
  });

  const currentEnv = (): DraftEnv | null => {
    const id = selectedId();
    if (id === null) return null;
    return draftEnvs().find((e) => e.id === id) ?? null;
  };

  const updateCurrentEnv = (updater: (env: DraftEnv) => DraftEnv) => {
    const id = selectedId();
    if (id === null) return;
    draftEnvs.update((list) => list.map((e) => (e.id === id ? updater(e) : e)));
  };

  const onAddEnv = () => {
    const list = draftEnvs();
    const name = makeUniqueName("new-env", list);
    const created: DraftEnv = {
      id: nextId++,
      name,
      variables: [],
    };
    draftEnvs.set([...list, created]);
    selectedId.set(created.id);
    error.set(null);
  };

  const onCloneCurrentEnv = () => {
    const current = currentEnv();
    if (!current) return;
    const list = draftEnvs();
    const baseName = current.name.trim() ? `${current.name.trim()}-copy` : "env-copy";
    const cloned: DraftEnv = {
      id: nextId++,
      name: makeUniqueName(baseName, list),
      variables: current.variables.map((v) => ({ key: v.key, value: v.value })),
    };
    const idx = list.findIndex((e) => e.id === current.id);
    const next = [...list];
    next.splice(idx + 1, 0, cloned);
    draftEnvs.set(next);
    selectedId.set(cloned.id);
    error.set(null);
  };

  const onDeleteCurrentEnv = () => {
    const current = currentEnv();
    if (!current) return;
    const list = draftEnvs();
    const idx = list.findIndex((e) => e.id === current.id);
    const next = list.filter((e) => e.id !== current.id);
    draftEnvs.set(next);
    if (activeDraftId() === current.id) {
      activeDraftId.set(null);
    }
    if (next.length === 0) {
      selectedId.set(null);
    } else {
      const nextIdx = Math.min(idx, next.length - 1);
      selectedId.set(next[nextIdx].id);
    }
    error.set(null);
  };

  const onAddVariable = () => {
    updateCurrentEnv((env) => ({
      ...env,
      variables: [...env.variables, { key: "", value: "" }],
    }));
  };

  const onUpdateVariable = (index: number, patch: Partial<EnvVariable>) => {
    updateCurrentEnv((env) => ({
      ...env,
      variables: env.variables.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));
  };

  const onRemoveVariable = (index: number) => {
    updateCurrentEnv((env) => ({
      ...env,
      variables: env.variables.filter((_, i) => i !== index),
    }));
  };

  const handleClose = () => {
    if (saving()) return;
    props.onClose();
  };

  const handleSave = async () => {
    if (saving()) return;
    const list = draftEnvs();
    const seen = new Set<string>();
    const normalized: WorkspaceEnvironment[] = [];

    for (const env of list) {
      const trimmedName = env.name.trim();
      if (!trimmedName) {
        error.set("Environment name cannot be empty.");
        selectedId.set(env.id);
        return;
      }
      if (seen.has(trimmedName)) {
        error.set(`Duplicate environment name: "${trimmedName}".`);
        selectedId.set(env.id);
        return;
      }
      seen.add(trimmedName);
      normalized.push({
        name: trimmedName,
        variables: env.variables
          .filter((v) => v.key.trim().length > 0)
          .map((v) => ({ key: v.key.trim(), value: v.value })),
      });
    }

    const trackedActive = list.find((e) => e.id === activeDraftId());
    const nextActive = trackedActive
      ? trackedActive.name.trim()
      : normalized[0]?.name ?? null;

    saving.set(true);
    error.set(null);
    try {
      await props.onSave(normalized, nextActive);
      props.onClose();
    } catch (err) {
      error.set(err instanceof Error ? err.message : String(err));
    } finally {
      saving.set(false);
    }
  };

  return (
    <Dialog
      open={props.open}
      accessibilityLabel="Manage Environments"
      class="w-[680px]"
      onOpenChange={({ open }) => {
        if (!open) handleClose();
      }}
    >
      <View class="gap-3">
        <View class="flex-row items-center justify-between">
          <Text class="text-base font-medium text-foreground">
            Manage Environments
          </Text>
        </View>

        <View class="flex-row h-96 border border-border rounded-(--radius-control) overflow-hidden">
          {/* Left: Environment list */}
          <View class="w-48 bg-background border-r border-border">
            <View class="flex-row items-center justify-between px-2.5 py-2 border-b border-divider">
              <Text class="text-xs font-medium text-muted-foreground">
                Environments
              </Text>
              <Button variant="ghost" class="h-6 px-2 text-xs" onPress={onAddEnv}>
                <Text class="text-xs">+ New</Text>
              </Button>
            </View>

            <Scroll class="flex-1 p-1.5">
              {draftEnvs().length === 0 ? (
                <View class="p-2">
                  <Text class="text-xs text-muted-foreground">
                    No environments yet.
                  </Text>
                </View>
              ) : (
                <View class="gap-0.5">
                  {draftEnvs().map((env) => {
                    const isSelected = selectedId() === env.id;
                    return (
                      <Button
                        variant="ghost"
                        class={`w-full h-7 px-2 justify-start ${
                          isSelected ? "bg-selected text-primary-text" : ""
                        }`}
                        onPress={() => selectedId.set(env.id)}
                      >
                        <Text
                          class={`text-xs truncate ${
                            isSelected
                              ? "font-semibold text-primary-text"
                              : "text-foreground"
                          }`}
                        >
                          {env.name.trim() || "(Unnamed)"}
                        </Text>
                      </Button>
                    );
                  })}
                </View>
              )}
            </Scroll>
          </View>

          {/* Right: Selected environment details & variables */}
          <View class="flex-1 bg-panel">
            {currentEnv() ? (
              <View class="flex-1">
                <View class="flex-row items-center gap-2 p-2.5 border-b border-divider">
                  <Input
                    class="flex-1"
                    value={currentEnv()?.name ?? ""}
                    placeholder="Environment name"
                    onChange={({ value }) =>
                      updateCurrentEnv((env) => ({ ...env, name: value }))
                    }
                    accessibilityLabel="Environment name"
                  />
                  <Button variant="outline" onPress={onCloneCurrentEnv}>
                    <Text class="text-xs">Clone</Text>
                  </Button>
                  <Button variant="destructive" onPress={onDeleteCurrentEnv}>
                    <Text class="text-xs">Delete</Text>
                  </Button>
                </View>

                <Scroll class="flex-1 p-2.5">
                  <View class="gap-2">
                    <View class="flex-row items-center gap-2 px-1">
                      <Text class="flex-1 text-xs font-medium text-muted-foreground">
                        Variable
                      </Text>
                      <Text class="flex-1 text-xs font-medium text-muted-foreground">
                        Value
                      </Text>
                      <View class="w-8" />
                    </View>

                    {(currentEnv()?.variables ?? []).map((v, index) => (
                      <View
                        class="flex-row items-center gap-2"
                      >
                        <Input
                          class="flex-1"
                          value={v.key}
                          placeholder="Key"
                          onChange={({ value }) =>
                            onUpdateVariable(index, { key: value })
                          }
                          accessibilityLabel={`Variable key ${index + 1}`}
                        />
                        <Input
                          class="flex-1"
                          value={v.value}
                          placeholder="Value"
                          onChange={({ value }) =>
                            onUpdateVariable(index, { value })
                          }
                          accessibilityLabel={`Variable value ${index + 1}`}
                        />
                        <Button
                          variant="ghost"
                          class="w-8 px-0"
                          onPress={() => onRemoveVariable(index)}
                          accessibilityLabel={`Remove variable ${index + 1}`}
                        >
                          <Text class="text-muted-foreground">×</Text>
                        </Button>
                      </View>
                    ))}

                    <View class="pt-1">
                      <Button
                        variant="outline"
                        class="self-start"
                        onPress={onAddVariable}
                      >
                        <Text class="text-xs">+ Add Variable</Text>
                      </Button>
                    </View>
                  </View>
                </Scroll>
              </View>
            ) : (
              <View class="flex-1 items-center justify-center p-4 gap-2">
                <Text class="text-sm text-muted-foreground">
                  Select an environment or create a new one.
                </Text>
                <Button variant="outline" onPress={onAddEnv}>
                  <Text class="text-xs">+ New Environment</Text>
                </Button>
              </View>
            )}
          </View>
        </View>

        <View class="flex-row items-center justify-between gap-2 pt-1">
          <View class="flex-1">
            {error() ? (
              <Text class="text-xs text-destructive">{error()}</Text>
            ) : null}
          </View>
          <View class="flex-row items-center gap-2">
            <Button variant="ghost" disabled={saving()} onPress={handleClose}>
              <Text>Cancel</Text>
            </Button>
            <Button
              variant="primary"
              disabled={saving()}
              onPress={() => {
                void handleSave();
              }}
            >
              <Text>{saving() ? "Saving..." : "Save"}</Text>
            </Button>
          </View>
        </View>
      </View>
    </Dialog>
  );
}
