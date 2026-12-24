// A draft in the drafts view: where it would go, its content as a
// message would show it, and what can be done with it.

import "./drafts_view.css";
import "../message_feed/recipient_header.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, onSettled} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import type {Draft} from "../compose/compose_drafts.ts";
import {Button} from "../controls/button.tsx";
import {CopyButton} from "../controls/copy_button.tsx";
import {ConversationIcon} from "../conversation_icon.tsx";
import {is_same_day} from "../dates.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, CheckIcon, ChevronRightIcon} from "../icons.tsx";
import {
    format_exact_time,
    format_message_time,
    format_recipient_date,
} from "../message_feed/time_format.ts";
import {unsent_dm_label} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {is_click_in_message} from "../views/card_list.ts";

import {render_draft_preview} from "./draft_preview.ts";
import type {DraftEntry} from "./drafts_data.ts";

// As Zulip's format_draft: the time for a draft of today, else the
// day.
function draft_time(updated_at: number, today: Date, twenty_four_hour_time: boolean): string {
    const seconds = updated_at / 1000;
    if (is_same_day(new Date(updated_at), today)) {
        return format_message_time(seconds, twenty_four_hour_time);
    }
    return format_recipient_date(seconds, today, false).text;
}

function DraftHeader(props: {draft: Draft; today: Date}): JSX.Element {
    const {state} = use_app();
    const time = (): JSX.Element => (
        <span
            class="draft-card-time"
            data-tooltip={format_exact_time(
                props.draft.updated_at / 1000,
                state.user_settings.twenty_four_hour_time,
            )}
        >
            {draft_time(
                props.draft.updated_at,
                props.today,
                state.user_settings.twenty_four_hour_time,
            )}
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
                                class="recipient-header-channel-icon channel-sign"
                                channel={channel()}
                            />
                            <span
                                dir="auto"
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
                            dir="auto"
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

export function SelectBox(props: {checked: boolean}): JSX.Element {
    return (
        <span class="drafts-select-box" aria-hidden="true">
            <Show when={props.checked}>
                <CheckIcon class="drafts-select-check" />
            </Show>
        </span>
    );
}

export function DraftCard(props: {
    entry: DraftEntry;
    today: Date;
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
                <DraftHeader draft={props.entry.draft} today={props.today} />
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
