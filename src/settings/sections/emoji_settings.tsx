// Organization settings: Custom emoji, as zulip/zulip's
// settings_emoji.ts and emoji_settings_admin.hbs (Apache-2.0). Users
// the organization lets add emoji upload images, several at once; an
// emoji's author and administrators may deactivate it, also with
// others.

import "../settings_table.css";
import "./emoji_list.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createMemo, createSignal, flush, onCleanup} from "solid-js";

import {ApiError} from "../../api/client.ts";
import {Button, ButtonLink} from "../../controls/button.tsx";
import {use_server_emoji_data} from "../../emoji/use_emoji_data.ts";
import {hotkey_priority, use_hotkeys} from "../../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../../i18n.ts";
import {TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {send_when_allowed} from "../../state/retry.ts";
import type {AppState, RealmEmoji} from "../../state/types.ts";
import {deactivate_custom_emoji} from "../api/custom_emoji.ts";
import {SUPPORTED_IMAGE_TYPES} from "../controls/image_file.ts";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsBanner, SettingsButton, SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTableEmpty} from "../settings_table.tsx";

import {AddEmojiDialog} from "./add_emoji_dialog.tsx";
import {EmojiList} from "./emoji_list.tsx";
import {can_deactivate_custom_emoji, user_can_add_custom_emoji} from "./emoji_permissions.ts";
import {compare_text} from "./table_sort.ts";

// The names of the default emoji, which a custom emoji of the same
// name overrides. Undefined until the server's emoji data arrives.
function use_default_emoji_names(state: AppState): Accessor<Set<string> | undefined> {
    const server_data = use_server_emoji_data(state);
    return createMemo(() => {
        const data = server_data();
        return data === undefined ? undefined : new Set(Object.values(data.code_to_names).flat());
    });
}

// What the user has chosen to deactivate, and the way to do it. It
// stands in for a dialog that asks, as choosing took a step already.
function ChosenBar(props: {
    chosen: readonly RealmEmoji[];
    error: string | undefined;
    is_busy: boolean;
    on_deactivate: () => void;
    on_cancel: () => void;
}): JSX.Element {
    const single = (): RealmEmoji | undefined =>
        props.chosen.length === 1 ? props.chosen[0] : undefined;
    return (
        <div class="emoji-bar frame-colors">
            <div class="emoji-bar-text" role="status">
                <div class="emoji-bar-count">
                    {$t(
                        {defaultMessage: "{count, plural, one {# chosen} other {# chosen}}"},
                        {count: props.chosen.length},
                    )}
                </div>
                <Show
                    when={props.error}
                    fallback={
                        <div class="emoji-bar-note">
                            <span class="emoji-bar-sentence">
                                {$t(
                                    {
                                        defaultMessage:
                                            "{count, plural, one {Messages that have it keep it.} other {Messages that have them keep them.}}",
                                    },
                                    {count: props.chosen.length},
                                )}
                            </span>{" "}
                            <span class="emoji-bar-sentence">
                                {$t({defaultMessage: "This action cannot be undone."})}
                            </span>
                        </div>
                    }
                >
                    {(message) => <div class="emoji-bar-error">{message()}</div>}
                </Show>
            </div>
            <Show when={single()}>
                {(emoji) => (
                    <ButtonLink
                        variant="secondary"
                        href={emoji().source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {$t({defaultMessage: "Open image"})}
                    </ButtonLink>
                )}
            </Show>
            <Button variant="secondary" onClick={props.on_cancel}>
                {$t({defaultMessage: "Cancel"})}
            </Button>
            <Button
                variant="danger"
                disabled={props.chosen.length === 0}
                aria-disabled={props.is_busy ? "true" : undefined}
                onClick={() => {
                    if (!props.is_busy) {
                        props.on_deactivate();
                    }
                }}
            >
                <TrashIcon class="settings-button-icon" />
                {$t({defaultMessage: "Remove {count, number}"}, {count: props.chosen.length})}
            </Button>
        </div>
    );
}

export function EmojiSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [new_files, set_new_files] = createSignal<readonly File[]>([]);
    const [is_choosing, set_is_choosing] = createSignal(false);
    const [chosen_ids, set_chosen_ids] = createSignal<ReadonlySet<string>>(new Set());
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const [is_busy, set_is_busy] = createSignal(false);
    const default_names = use_default_emoji_names(state);
    const is_default_emoji = (name: string): boolean => default_names()?.has(name) === true;
    let section: HTMLDivElement | undefined;
    let file_input: HTMLInputElement | undefined;
    let scroller: HTMLDivElement | undefined;
    // Stops the emoji that are being deactivated.
    let deactivation: AbortController | undefined;
    onCleanup(() => {
        deactivation?.abort();
    });

    const active_emoji = createMemo(() =>
        Object.values(state.realm_emoji)
            .filter((emoji) => !emoji.deactivated)
            .toSorted((a, b) => compare_text(a.name, b.name)),
    );
    const shown_emoji = createMemo(() => {
        const query = filter().trim().toLowerCase();
        const name_query = query.replaceAll(" ", "_");
        return active_emoji().filter(
            (emoji) =>
                // The user sees all that they are about to deactivate.
                chosen_ids().has(emoji.id) ||
                emoji.name.includes(name_query) ||
                (emoji.author_id !== null &&
                    state.users[emoji.author_id]?.full_name.toLowerCase().includes(query) === true),
        );
    });
    // Without those that someone else has deactivated meanwhile.
    const chosen = createMemo(() => active_emoji().filter((emoji) => chosen_ids().has(emoji.id)));
    const has_removable = createMemo(() =>
        active_emoji().some((emoji) => can_deactivate_custom_emoji(state, emoji)),
    );
    const can_add = (): boolean => user_can_add_custom_emoji(state);

    const choose = (emoji: RealmEmoji, is_chosen: boolean): void => {
        set_is_choosing(true);
        set_chosen_ids((current) => {
            const next = new Set(current);
            if (is_chosen) {
                next.add(emoji.id);
            } else {
                next.delete(emoji.id);
            }
            return next;
        });
    };
    const stop_choosing = (): void => {
        deactivation?.abort();
        set_is_busy(false);
        set_is_choosing(false);
        set_chosen_ids(new Set<string>());
        set_error(undefined);
        flush();
        if (document.activeElement !== document.body) {
            return;
        }
        // The button that was pressed is gone, and so is the one that
        // started choosing if the user can deactivate no other.
        const target =
            section?.querySelector<HTMLElement>(":scope .emoji-choose-several") ??
            section?.querySelector<HTMLElement>(":scope .settings-filter-input");
        target?.focus();
    };

    // Esc stops choosing before it closes the settings, wherever in
    // them the focus is.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay + 1,
        while_typing: true,
        overlay: () => section?.closest("[role=dialog]") ?? undefined,
        run() {
            if (!is_choosing()) {
                return false;
            }
            stop_choosing();
            return true;
        },
    });

    // One after another, as each is a request of its own. Those that
    // fail stay chosen.
    const deactivate_chosen = async (): Promise<void> => {
        const {signal} = (deactivation = new AbortController());
        set_is_busy(true);
        set_error(undefined);
        let has_failed = false;
        for (const {id, name} of chosen()) {
            // Someone else may have done it meanwhile.
            if (state.realm_emoji[id]?.deactivated !== false) {
                continue;
            }
            try {
                await send_when_allowed(async () => deactivate_custom_emoji(account, name), signal);
                set_chosen_ids(
                    (current) => new Set([...current].filter((chosen_id) => chosen_id !== id)),
                );
            } catch (request_error) {
                if (signal.aborted) {
                    return;
                }
                if (!(request_error instanceof ApiError && request_error.http_status === 404)) {
                    has_failed = true;
                    set_error(error_message(request_error));
                }
            }
            if (signal.aborted) {
                return;
            }
        }
        set_is_busy(false);
        if (!has_failed) {
            stop_choosing();
        }
    };

    const add_files = (files: FileList | null | undefined): void => {
        set_new_files([...(files ?? [])]);
    };

    return (
        <div
            ref={(element) => {
                section = element;
            }}
            class="emoji-settings"
            onDragOver={(event) => {
                if (can_add()) {
                    event.preventDefault();
                }
            }}
            onDrop={(event) => {
                if (can_add()) {
                    event.preventDefault();
                    add_files(event.dataTransfer?.files);
                }
            }}
        >
            <Show
                when={can_add()}
                fallback={
                    <SettingsBanner variant="info">
                        {$t({defaultMessage: "You do not have permission to add custom emoji."})}
                    </SettingsBanner>
                }
            >
                <SettingsListIntro>
                    {$t(
                        {
                            defaultMessage:
                                "Add extra emoji for members of the {realm_name} organization.",
                        },
                        {realm_name: state.realm.realm_name},
                    )}{" "}
                    <span class="emoji-intro-mouse">
                        {$t({
                            defaultMessage:
                                "You can add several images at once, or drop them here.",
                        })}
                    </span>
                    <span class="emoji-intro-touch">
                        {$t({defaultMessage: "You can add several images at once."})}
                    </span>
                </SettingsListIntro>
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Custom emoji"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={(value) => {
                        set_filter(value);
                        if (scroller !== undefined) {
                            scroller.scrollTop = 0;
                        }
                    }}
                    placeholder={$t({defaultMessage: "Filter by name or person"})}
                />
                <Show when={!is_choosing()}>
                    <Show when={has_removable()}>
                        <SettingsButton
                            class="emoji-choose-several"
                            variant="neutral"
                            on_click={() => {
                                set_is_choosing(true);
                                flush();
                                section
                                    ?.querySelector<HTMLInputElement>(":scope .emoji-tile-checkbox")
                                    ?.focus();
                            }}
                        >
                            {$t({defaultMessage: "Choose several"})}
                        </SettingsButton>
                    </Show>
                    <Show when={can_add()}>
                        <SettingsAddButton
                            text={$t({defaultMessage: "Add a new emoji"})}
                            on_click={() => {
                                file_input?.click();
                            }}
                        />
                    </Show>
                </Show>
            </SettingsListHeader>
            <input
                ref={(element) => {
                    file_input = element;
                }}
                type="file"
                multiple
                hidden
                accept={SUPPORTED_IMAGE_TYPES.join(",")}
                onChange={(event) => {
                    add_files(event.currentTarget.files);
                    // So that the same files can be chosen again.
                    event.currentTarget.value = "";
                }}
            />
            <div
                ref={(element) => {
                    scroller = element;
                }}
                class="settings-table-wrapper"
                data-lazy-scroller=""
            >
                <Show
                    when={shown_emoji().length > 0}
                    fallback={
                        <SettingsTableEmpty>
                            {active_emoji().length > 0
                                ? $t({
                                      defaultMessage: "No custom emojis match your current filter.",
                                  })
                                : $t({defaultMessage: "There are no custom emoji."})}
                        </SettingsTableEmpty>
                    }
                >
                    <EmojiList
                        emoji={shown_emoji()}
                        is_default_emoji={is_default_emoji}
                        is_choosing={is_choosing()}
                        is_chosen={(emoji) => chosen_ids().has(emoji.id)}
                        is_busy={is_busy()}
                        on_choose={choose}
                    />
                </Show>
            </div>
            <Show when={is_choosing()}>
                <ChosenBar
                    chosen={chosen()}
                    error={error()}
                    is_busy={is_busy()}
                    on_deactivate={() => {
                        void deactivate_chosen();
                    }}
                    on_cancel={stop_choosing}
                />
            </Show>
            <Show when={new_files().length > 0}>
                <AddEmojiDialog
                    files={new_files()}
                    is_default_emoji={is_default_emoji}
                    on_close={() => {
                        set_new_files([]);
                    }}
                />
            </Show>
        </div>
    );
}
