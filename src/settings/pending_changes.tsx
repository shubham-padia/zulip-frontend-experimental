// Changes that the user has yet to save or discard, with the buttons for
// it beside the title. Organization settings collect changes, as the
// web app does.

import "./settings_controls.css";

import type {JSX} from "@solidjs/web";
import {
    Show,
    createContext,
    createEffect,
    createMemo,
    createRoot,
    createSignal,
    getOwner,
    runWithOwner,
    untrack,
    useContext,
} from "solid-js";
import type * as z from "zod/mini";

import {$t} from "../i18n.ts";

import {create_save_status} from "./save_status.tsx";
import {SettingsButton} from "./settings_controls.tsx";

// Changes made in a subsection of organization settings, kept until
// the user saves or discards them, as the web app's
// settings_components.ts does. Values are keyed by API parameter
// name; a field shows pending.value(name, server, schema): the
// pending value, or the server's.
//
// When the server's value of any field the subsection shows changes
// while it has changes, such as from another client's edit, the
// changes are discarded and the subsection shows the server's
// values, as the web app's sync_realm_settings does.
export type PendingChanges = {
    value: <T>(name: string, server: () => T, schema: z.ZodMiniType<T>) => T;
    set: (name: string, value: unknown, server_value: unknown) => void;
    has_changes: () => boolean;
    changes: () => Record<string, unknown>;
    discard: () => void;
};

type PendingState = {
    changes: Record<string, unknown>;
    // The server's value of each field when the first change was
    // made, as JSON.
    server_values: Record<string, string>;
};

//
// Changes with a key stay when the user goes to another section and
// back, until the settings close: the web app hides sections it has
// built rather than removing them.
export function create_pending_changes(key?: string): PendingChanges {
    const kept = useContext(KeptChangesContext);
    return key === undefined || kept === null ? new_pending_changes() : kept(key);
}

// Gives the changes kept for a key.
export type KeptChanges = (key: string) => PendingChanges;

export const KeptChangesContext = createContext<KeptChanges | null>(null);

// The changes live as long as the component that calls this.
export function create_kept_changes(): KeptChanges {
    const owner = createRoot(() => getOwner());
    const all = new Map<string, PendingChanges>();
    return (key) => {
        const existing = all.get(key);
        if (existing !== undefined) {
            return existing;
        }
        const pending = runWithOwner(owner, new_pending_changes);
        all.set(key, pending);
        return pending;
    };
}

function new_pending_changes(): PendingChanges {
    const [pending, set_pending] = createSignal<PendingState>({changes: {}, server_values: {}});
    // The server's value of each field the subsection has shown.
    const servers = new Map<string, () => unknown>();
    const server_json = (name: string): string => JSON.stringify(servers.get(name)?.() ?? null);
    const is_outdated = (state: PendingState): boolean =>
        Object.entries(state.server_values).some(([name, json]) => server_json(name) !== json);
    const outdated = createMemo(() => is_outdated(pending()));
    const changes = (): Record<string, unknown> => (outdated() ? {} : pending().changes);
    createEffect(outdated, (stale) => {
        if (stale) {
            set_pending({changes: {}, server_values: {}});
        }
    });
    return {
        value<T>(name: string, server: () => T, schema: z.ZodMiniType<T>): T {
            servers.set(name, server);
            const all = changes();
            if (!Object.hasOwn(all, name)) {
                return server();
            }
            const parsed = schema.safeParse(all[name]);
            return parsed.success ? parsed.data : server();
        },
        set(name, value, server_value) {
            set_pending((current) =>
                untrack(() => {
                    const now: Record<string, string> = Object.fromEntries(
                        [...servers.keys()].map((key): [string, string] => [key, server_json(key)]),
                    );
                    const fresh = Object.keys(current.changes).length === 0 || is_outdated(current);
                    // A field shown since the first change, such as one
                    // that change revealed, is compared from now on.
                    const next: PendingState = fresh
                        ? {changes: {}, server_values: now}
                        : {
                              changes: {...current.changes},
                              server_values: {...now, ...current.server_values},
                          };
                    if (JSON.stringify(value) === JSON.stringify(server_value)) {
                        Reflect.deleteProperty(next.changes, name);
                    } else {
                        next.changes[name] = value;
                    }
                    return next;
                }),
            );
        },
        has_changes: () => Object.keys(changes()).length > 0,
        changes,
        discard() {
            set_pending({changes: {}, server_values: {}});
        },
    };
}

function is_typing(): boolean {
    return document.activeElement?.matches("textarea, input[type='text']") ?? false;
}

// Save changes / Discard, beside a subsection title.
export function SaveDiscardButtons(props: {
    pending: PendingChanges;
    on_save: (changes: Record<string, unknown>) => Promise<unknown>;
    // Keeps the changes from being saved while they are invalid, such
    // as a custom time limit that is not a number; the reason, if
    // given, shows on the Save button.
    save_disabled?: boolean;
    save_disabled_reason?: string | undefined;
    // Takes over from the Save button for changes that need the user's
    // confirmation first, to call save once they give it.
    confirm_save?: ((save: () => Promise<void>) => void) | undefined;
}): JSX.Element {
    const {status, run, clear} = create_save_status();
    const saving = (): boolean => status().kind === "saving";
    const failure = (): string | undefined => {
        const current = status();
        return current.kind === "failed" ? current.message : undefined;
    };
    // The first change brings the buttons into view, so that the user
    // does not miss them, unless they are typing.
    let anchor: HTMLSpanElement | undefined;
    createEffect(
        () => props.pending.has_changes(),
        (has_changes) => {
            if (has_changes && !is_typing()) {
                anchor?.scrollIntoView?.({block: "nearest"});
            }
        },
        {defer: true},
    );
    const save = async (): Promise<void> => {
        const changes = props.pending.changes();
        await run(async () => {
            await props.on_save(changes);
            // Changes made since the save began are still to be saved.
            if (JSON.stringify(props.pending.changes()) === JSON.stringify(changes)) {
                props.pending.discard();
            }
        });
    };
    return (
        <>
            <Show when={props.pending.has_changes() || saving()}>
                <div class="settings-save-discard">
                    <span
                        class="settings-save-button-wrapper"
                        data-tooltip={props.save_disabled_reason}
                    >
                        <SettingsButton
                            variant="brand"
                            size="compact"
                            disabled={props.save_disabled === true}
                            busy={saving()}
                            on_click={() => {
                                if (props.confirm_save === undefined) {
                                    void save();
                                } else {
                                    props.confirm_save(save);
                                }
                            }}
                        >
                            {saving()
                                ? $t({defaultMessage: "Saving…"})
                                : $t({defaultMessage: "Save changes"})}
                        </SettingsButton>
                    </span>
                    <Show when={!saving()}>
                        <SettingsButton
                            variant="neutral"
                            size="compact"
                            on_click={() => {
                                clear();
                                props.pending.discard();
                            }}
                        >
                            {$t({defaultMessage: "Discard"})}
                        </SettingsButton>
                    </Show>
                </div>
            </Show>
            <span
                ref={(element) => {
                    anchor = element;
                }}
                class="settings-save-status"
                role="status"
            >
                <Show when={status().kind === "saved" && !props.pending.has_changes()}>
                    <span class="settings-save-status-saved">{$t({defaultMessage: "Saved"})}</span>
                </Show>
            </span>
            <Show when={failure()}>
                {(message) => (
                    <span class="settings-save-status settings-save-status-failed" role="alert">
                        {message()}
                    </span>
                )}
            </Show>
        </>
    );
}
