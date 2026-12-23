// The drafts view at #drafts, as zulip/zulip's drafts overlay
// (web/src/drafts_overlay_ui.ts, Apache-2.0): the drafts of the
// current conversation, then the others, each with Restore,
// Delete and Copy, and a selection to delete many. Frosted draws it on the
// message sheet, as a card per draft.

import "./drafts_view.css";
import "../message_feed/recipient_header.css";
import "../popovers/user_card.css";
import "../views/view_parts.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, onSettled} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import type {Draft} from "../compose/compose_drafts.ts";
import {compose_drafts} from "../compose/compose_drafts.ts";
import {compose_controller, draft_compose_options} from "../compose/compose_state.ts";
import {Button} from "../controls/button.tsx";
import {CopyButton} from "../controls/copy_button.tsx";
import {ToastRegion} from "../controls/toast.tsx";
import {ConversationIcon} from "../conversation_icon.tsx";
import {calendar_days_between} from "../dates.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CheckIcon, ChevronRightIcon, CloseIcon, FileTextIcon} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {
    format_exact_time,
    format_message_time,
    format_recipient_date,
} from "../message_feed/time_format.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self, unsent_dm_label} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {leave_card_view} from "../routing/history_depth.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {is_click_in_message, move_card_focus} from "../views/card_list.ts";
import {CardListHint} from "../views/card_list_hint.tsx";
import {use_card_view_hotkeys} from "../views/card_view_hotkeys.ts";
import {EmptyState} from "../views/empty_state.tsx";

import {render_draft_preview} from "./draft_preview.ts";
import type {DraftEntry, DraftsConversation} from "./drafts_data.ts";
import {
    drafts_conversation,
    group_drafts,
    restorable_user_ids,
    restore_narrow,
} from "./drafts_data.ts";

// As Zulip's format_draft: the time for a draft of today, else the
// day.
function draft_time(updated_at: number, twenty_four_hour_time: boolean): string {
    const seconds = updated_at / 1000;
    if (calendar_days_between(new Date(updated_at), new Date()) === 0) {
        return format_message_time(seconds, twenty_four_hour_time);
    }
    return format_recipient_date(seconds, new Date(), false).text;
}

function DraftHeader(props: {draft: Draft}): JSX.Element {
    const {state} = use_app();
    const time = (): JSX.Element => (
        <span
            class="draft-card-time"
            data-tooltip={format_exact_time(
                props.draft.updated_at / 1000,
                state.user_settings.twenty_four_hour_time,
            )}
        >
            {draft_time(props.draft.updated_at, state.user_settings.twenty_four_hour_time)}
        </span>
    );
    const channel_draft = (): (Draft & {kind: "channel"}) | undefined =>
        props.draft.kind === "channel" ? props.draft : undefined;
    const dm_label = createMemo(() => {
        const draft = props.draft;
        if (draft.kind !== "dm") {
            return "";
        }
        if (draft.user_ids.length === 0) {
            return $t({defaultMessage: "No DM recipients"});
        }
        return unsent_dm_label(draft.user_ids, state);
    });
    return (
        <Show
            when={channel_draft()}
            fallback={
                <div class="recipient-header recipient-header-dm draft-card-header">
                    <ConversationIcon
                        user_ids={props.draft.kind === "dm" ? props.draft.user_ids : []}
                        class="recipient-header-dm-icon"
                    />
                    <span
                        class={[
                            "recipient-header-dm-label",
                            {
                                "draft-card-unknown":
                                    props.draft.kind === "dm" && props.draft.user_ids.length === 0,
                            },
                        ]}
                    >
                        {dm_label()}
                    </span>
                    {time()}
                </div>
            }
        >
            {(draft) => {
                const channel = createMemo(() => {
                    const channel_id = draft().channel_id;
                    return channel_id === undefined ? undefined : find_channel(state, channel_id);
                });
                const color = (): string | undefined => {
                    const channel_id = draft().channel_id;
                    return channel_id === undefined
                        ? undefined
                        : subscription_color(state, channel_id);
                };
                const topic = createMemo(() => {
                    if (draft().topic !== "") {
                        return {text: draft().topic, empty: false};
                    }
                    // As Zulip, which can name the empty topic only
                    // in a channel that allows it.
                    return can_use_empty_topic(state, channel())
                        ? {text: get_final_topic_display_name("", state.realm), empty: true}
                        : {text: $t({defaultMessage: "No topic entered"}), empty: true};
                });
                return (
                    <div
                        class="recipient-header recipient-header-channel draft-card-header"
                        style={{"--color-recipient-channel": vivid_channel_color(color())}}
                    >
                        <span class="recipient-header-channel-name">
                            <ChannelIcon
                                class="recipient-header-channel-icon"
                                channel={channel()}
                            />
                            <span
                                class={[
                                    "recipient-header-channel-label",
                                    {"draft-card-unknown": channel() === undefined},
                                ]}
                            >
                                {channel()?.name ?? $t({defaultMessage: "No channel selected"})}
                            </span>
                        </span>
                        <ChevronRightIcon class="recipient-header-separator" />
                        <span
                            class={[
                                "recipient-header-topic",
                                {"recipient-header-topic-empty": topic().empty},
                            ]}
                        >
                            {topic().text}
                        </span>
                        {time()}
                    </div>
                );
            }}
        </Show>
    );
}

// The draft's content as a message would show it, rendered once the
// card scrolls into view.
function DraftContent(props: {content: string; channel_id: number | undefined}): JSX.Element {
    const {actions} = use_app();
    const [rendered, set_rendered] = createSignal<{content: string; html: string} | undefined>(
        undefined,
    );
    const [visible, set_visible] = createSignal(false);
    let element: HTMLDivElement | undefined;
    onSettled(() => {
        if (element === undefined || typeof IntersectionObserver === "undefined") {
            set_visible(true);
            return undefined;
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                set_visible(true);
                observer.disconnect();
            }
        });
        observer.observe(element);
        return () => {
            observer.disconnect();
        };
    });
    createEffect(
        () => (visible() ? {content: props.content, channel_id: props.channel_id} : undefined),
        (draft) => {
            if (draft === undefined) {
                return undefined;
            }
            const {content, channel_id} = draft;
            const status = {current: true};
            void (async () => {
                try {
                    const html = await render_draft_preview(
                        actions.render_message,
                        content,
                        channel_id,
                    );
                    if (status.current) {
                        set_rendered({content, html});
                    }
                } catch {
                    // The plain text stays.
                }
            })();
            return () => {
                status.current = false;
            };
        },
    );
    const html = (): string | undefined => {
        const current = rendered();
        return current?.content === props.content ? current.html : undefined;
    };
    return (
        <div
            ref={(div) => {
                element = div;
            }}
            class="draft-card-content"
        >
            <Show when={html()} fallback={<p class="draft-card-plain-text">{props.content}</p>}>
                {(content) => (
                    <RenderedContent
                        message={{
                            content: content(),
                            is_stream_wildcard_mentioned: false,
                            is_topic_wildcard_mentioned: false,
                        }}
                    />
                )}
            </Show>
        </div>
    );
}

function SelectBox(props: {checked: boolean}): JSX.Element {
    return (
        <span class="drafts-select-box" aria-hidden="true">
            <Show when={props.checked}>
                <CheckIcon class="drafts-select-check" />
            </Show>
        </span>
    );
}

function DraftCard(props: {
    entry: DraftEntry;
    selected: boolean;
    on_restore: () => void;
    on_delete: () => void;
    on_toggle_selected: () => void;
}): JSX.Element {
    return (
        <article
            class={["draft-card", {"draft-card-selected": props.selected}]}
            tabindex="0"
            data-draft-id={props.entry.draft_id}
            aria-label={$t({defaultMessage: "Draft"})}
        >
            {/* As in Zulip, clicking the draft restores it. */}
            <div
                class="draft-card-restore-area"
                onClick={(event) => {
                    if (!is_click_in_message(event)) {
                        // The click has done its work, and does not also
                        // close the compose box.
                        event.preventDefault();
                        props.on_restore();
                    }
                }}
            >
                <DraftHeader draft={props.entry.draft} />
                <DraftContent
                    content={props.entry.draft.content}
                    channel_id={
                        props.entry.draft.kind === "channel"
                            ? props.entry.draft.channel_id
                            : undefined
                    }
                />
            </div>
            <div class="draft-card-actions">
                <button
                    type="button"
                    role="checkbox"
                    class="draft-select-button"
                    aria-checked={props.selected ? "true" : "false"}
                    aria-label={$t({defaultMessage: "Select draft"})}
                    data-tooltip={
                        props.selected
                            ? $t({defaultMessage: "Deselect draft"})
                            : $t({defaultMessage: "Select draft"})
                    }
                    onClick={() => {
                        props.on_toggle_selected();
                    }}
                >
                    <SelectBox checked={props.selected} />
                </button>
                <Button
                    variant="secondary"
                    size="small"
                    class="draft-restore-button"
                    onClick={() => {
                        props.on_restore();
                    }}
                >
                    {$t({defaultMessage: "Restore"})}
                </Button>
                <Button
                    variant="quiet"
                    size="small"
                    class="draft-delete-button"
                    data-tooltip={$t({defaultMessage: "Delete draft"})}
                    data-tooltip-hotkey="Backspace"
                    onClick={() => {
                        props.on_delete();
                    }}
                >
                    {$t({defaultMessage: "Delete"})}
                </Button>
                <CopyButton
                    class="draft-copy-button"
                    text={props.entry.draft.content}
                    label={$t({defaultMessage: "Copy draft"})}
                />
            </div>
        </article>
    );
}

function DraftList(props: {
    entries: DraftEntry[];
    selected: ReadonlySet<string>;
    on_restore: (draft_id: string) => void;
    on_delete: (draft_id: string) => void;
    on_toggle_selected: (draft_id: string) => void;
}): JSX.Element {
    return (
        <For each={props.entries} keyed={(entry) => entry.draft_id}>
            {(entry) => (
                <DraftCard
                    entry={entry()}
                    selected={props.selected.has(entry().draft_id)}
                    on_restore={() => {
                        props.on_restore(entry().draft_id);
                    }}
                    on_delete={() => {
                        props.on_delete(entry().draft_id);
                    }}
                    on_toggle_selected={() => {
                        props.on_toggle_selected(entry().draft_id);
                    }}
                />
            )}
        </For>
    );
}

// The heading of the current conversation's drafts, as Zulip's.
function conversation_heading(
    conversation: DraftsConversation,
    state: ReturnType<typeof use_app>["state"],
): string {
    if (conversation.kind === "dm") {
        if (is_conversation_with_self(conversation.user_ids, state)) {
            return $t({defaultMessage: "Drafts from conversation with yourself"});
        }
        return $t(
            {defaultMessage: "Drafts from conversation with {recipients}"},
            {recipients: intl.formatList(get_recipient_names(conversation.user_ids, state))},
        );
    }
    const channel = find_channel(state, conversation.channel_id)?.name ?? "";
    if (conversation.topic === undefined) {
        return $t({defaultMessage: "Drafts from #{channel}"}, {channel});
    }
    const topic = get_final_topic_display_name(conversation.topic, state.realm);
    return $t({defaultMessage: "Drafts from #{channel} > {topic}"}, {channel, topic});
}

export function DraftsView(props: {
    // The narrow the user came from, whose drafts come first.
    previous_narrow: Narrow | undefined;
}): JSX.Element {
    const {state} = use_app();
    const drafts = compose_drafts(state);
    const compose = compose_controller(state);
    let list_element: HTMLDivElement | undefined;

    const conversation = createMemo(() => {
        const current = drafts_conversation(compose.snapshot(), props.previous_narrow);
        // A channel that the user lost access to has no name for the
        // heading of its drafts.
        return current?.kind === "channel" && find_channel(state, current.channel_id) === undefined
            ? undefined
            : current;
    });
    const groups = createMemo(() => group_drafts(drafts.watch_all(), conversation()));
    const all_ids = createMemo(() =>
        [...groups().conversation, ...groups().other].map((entry) => entry.draft_id),
    );

    const [selected, set_selected] = createSignal<ReadonlySet<string>>(new Set());
    // Drafts that are gone, such as deleted in another tab, are no
    // longer selected.
    const selected_ids = createMemo(() => all_ids().filter((draft_id) => selected().has(draft_id)));
    const all_selected = (): boolean =>
        all_ids().length > 0 && selected_ids().length === all_ids().length;

    // What the last deletions removed, for Undo, as Zulip's
    // draft_undo_delete_list.
    const [deleted, set_deleted] = createSignal<Record<string, Draft>>({});
    const deleted_count = (): number => Object.keys(deleted()).length;

    function delete_drafts(draft_ids: string[]): void {
        const removed: Record<string, Draft> = {};
        for (const draft_id of draft_ids) {
            const draft = drafts.get(draft_id);
            if (draft !== undefined) {
                removed[draft_id] = draft;
            }
        }
        if (Object.keys(removed).length === 0) {
            return;
        }
        drafts.delete(Object.keys(removed));
        set_deleted((previous) => ({...previous, ...removed}));
        set_selected(
            (previous) => new Set([...previous].filter((id) => removed[id] === undefined)),
        );
    }

    function undo_delete(): void {
        drafts.undelete(deleted());
        set_deleted({});
    }

    function toggle_selected(draft_id: string): void {
        set_selected((previous) => {
            const next = new Set(previous);
            if (next.has(draft_id)) {
                next.delete(draft_id);
            } else {
                next.add(draft_id);
            }
            return next;
        });
    }

    // As Zulip's restore_draft: goes to the draft's conversation and
    // opens the compose box with it.
    function restore(draft_id: string): void {
        const draft = drafts.get(draft_id);
        if (draft === undefined) {
            return;
        }
        const narrow =
            restore_narrow(draft, (channel_id) =>
                can_use_empty_topic(state, find_channel(state, channel_id)),
            ) ?? props.previous_narrow;
        const options = draft_compose_options(
            draft_id,
            draft.kind === "channel"
                ? draft
                : {...draft, user_ids: restorable_user_ids(draft.user_ids, state)},
        );
        const field = compose.start(options, narrow);
        if (field !== undefined) {
            compose.request_when_shown({kind: "focus", field});
        }
        if (narrow === undefined) {
            leave_card_view();
        } else {
            open_narrow(state, narrow);
        }
    }

    function is_in_list(target: EventTarget | null): boolean {
        return target instanceof Node && list_element?.contains(target) === true;
    }

    function cards(): HTMLElement[] {
        return [...(list_element?.querySelectorAll<HTMLElement>(".draft-card") ?? [])];
    }

    // As Zulip's messages_overlay_ui: arrows move between drafts, also
    // with nothing focused, and on a focused draft, Enter restores
    // it, and Backspace or Delete deletes it.
    use_hotkeys({
        keys: ["ArrowDown", "ArrowUp", "J", "K"],
        priority: hotkey_priority.overlay,
        run(key, event) {
            if (event.target !== document.body && !is_in_list(event.target)) {
                return false;
            }
            move_card_focus(cards(), key === "ArrowUp" || key === "K" ? "up" : "down");
            return true;
        },
    });
    use_hotkeys({
        keys: ["Enter", "Backspace", "Delete"],
        priority: hotkey_priority.overlay,
        overlay: () => list_element,
        run(key, event) {
            if (!(event.target instanceof HTMLElement) || !event.target.matches(".draft-card")) {
                return false;
            }
            const card = event.target;
            const draft_id = card.dataset["draftId"];
            if (draft_id === undefined) {
                return false;
            }
            if (key === "Enter") {
                restore(draft_id);
                return true;
            }
            const all = cards();
            const index = all.indexOf(card);
            const sibling = all[index + 1] ?? all[index - 1];
            delete_drafts([draft_id]);
            sibling?.focus();
            return true;
        },
    });

    // D again also closes the drafts.
    use_card_view_hotkeys(["D"]);

    onSettled(() => {
        // As Zulip, the first draft has focus, for the keyboard.
        if (!is_touch_screen()) {
            cards()[0]?.focus({preventScroll: true});
        }
    });

    return (
        <div class="drafts-view">
            <Show
                when={all_ids().length > 0}
                fallback={
                    <EmptyState
                        icon={<FileTextIcon class="app-icon" />}
                        title={$t({defaultMessage: "No drafts."})}
                        description={$t({
                            defaultMessage:
                                "Drafts are saved when you close the compose box with unsent text.",
                        })}
                    />
                }
            >
                <div
                    ref={(element) => {
                        list_element = element;
                    }}
                    class="drafts-list"
                >
                    <CardListHint
                        text={{
                            defaultMessage:
                                "To restore a draft, click on it or press <z-shortcut></z-shortcut>.",
                        }}
                        touch_text={$t({defaultMessage: "Tap a draft to restore it."})}
                    >
                        <Show when={!state.user_settings.enable_drafts_synchronization}>
                            {" "}
                            {$t({
                                defaultMessage:
                                    "Drafts are not synced to other devices and browsers.",
                            })}
                        </Show>
                    </CardListHint>
                    <div class="view-tools">
                        <button
                            type="button"
                            role="checkbox"
                            class="drafts-select-all-button"
                            aria-checked={all_selected() ? "true" : "false"}
                            onClick={() => {
                                set_selected(
                                    all_selected() ? new Set<string>() : new Set(all_ids()),
                                );
                            }}
                        >
                            <SelectBox checked={all_selected()} />
                            {$t({defaultMessage: "Select all drafts"})}
                        </button>
                        <Button
                            variant="danger-outline"
                            class="drafts-delete-selected-button"
                            disabled={selected_ids().length === 0}
                            data-tooltip={
                                selected_ids().length === 0
                                    ? $t({defaultMessage: "No drafts selected"})
                                    : $t({defaultMessage: "Delete all selected drafts"})
                            }
                            onClick={() => {
                                delete_drafts(selected_ids());
                            }}
                        >
                            <Show
                                when={selected_ids().length > 0}
                                fallback={$t({defaultMessage: "Delete selected"})}
                            >
                                {$t(
                                    {defaultMessage: "Delete {count} selected"},
                                    {count: selected_ids().length},
                                )}
                            </Show>
                        </Button>
                    </div>
                    <Show when={groups().conversation.length > 0 ? conversation() : undefined}>
                        {(current) => (
                            <h2 class="drafts-group-heading">
                                {conversation_heading(current(), state)}
                            </h2>
                        )}
                    </Show>
                    <Show when={groups().conversation.length > 0}>
                        <DraftList
                            entries={groups().conversation}
                            selected={selected()}
                            on_restore={restore}
                            on_delete={(draft_id) => {
                                delete_drafts([draft_id]);
                            }}
                            on_toggle_selected={toggle_selected}
                        />
                        <Show when={groups().other.length > 0}>
                            <h2 class="drafts-group-heading">
                                {$t({defaultMessage: "Other drafts"})}
                            </h2>
                        </Show>
                    </Show>
                    <DraftList
                        entries={groups().other}
                        selected={selected()}
                        on_restore={restore}
                        on_delete={(draft_id) => {
                            delete_drafts([draft_id]);
                        }}
                        on_toggle_selected={toggle_selected}
                    />
                </div>
            </Show>
            <ToastRegion>
                <Show when={deleted_count() > 0}>
                    <div class="toast drafts-toast">
                        <span class="toast-text drafts-toast-message">
                            {$t(
                                {
                                    defaultMessage:
                                        "{count, plural, one {# draft was deleted.} other {# drafts were deleted.}}",
                                },
                                {count: deleted_count()},
                            )}
                        </span>
                        <button
                            type="button"
                            class="toast-action drafts-toast-undo-button"
                            onClick={undo_delete}
                        >
                            {$t({defaultMessage: "Undo"})}
                        </button>
                        <button
                            type="button"
                            class="drafts-toast-close-button"
                            aria-label={$t({defaultMessage: "Close"})}
                            onClick={() => {
                                set_deleted({});
                            }}
                        >
                            <CloseIcon class="drafts-toast-close-icon" />
                        </button>
                    </div>
                </Show>
            </ToastRegion>
        </div>
    );
}
