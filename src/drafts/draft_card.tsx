// A draft in the drafts view: where it would go, its content as a
// message would show it, and what can be done with it.

import "./drafts_view.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createSignal, onSettled} from "solid-js";

import type {Draft} from "../compose/compose_drafts.ts";
import {Button} from "../controls/button.tsx";
import {CopyButton} from "../controls/copy_button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, TrashIcon} from "../icons.tsx";
import {
    format_exact_time,
    format_message_time,
    format_recipient_date,
} from "../message_feed/time_format.ts";
import {unsent_dm_label} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {is_click_in_message} from "../views/card_list.ts";
import {
    UnsentChannelHeader,
    UnsentDirectMessageHeader,
    UnsentMessage,
} from "../views/unsent_message.tsx";

import {render_draft_preview} from "./draft_preview.ts";
import type {DraftEntry} from "./drafts_data.ts";

function DraftHeader(props: {draft: Draft; today: Date}): JSX.Element {
    const {state} = use_app();
    const date = createMemo(() =>
        format_recipient_date(props.draft.updated_at / 1000, props.today, false),
    );
    const date_text = (): JSX.Element => (
        <span class="draft-card-date" data-tooltip={date().title}>
            {date().text}
        </span>
    );
    const dm_label = (user_ids: number[]): string =>
        user_ids.length === 0
            ? $t({defaultMessage: "No DM recipients"})
            : unsent_dm_label(user_ids, state);
    return (
        <Switch>
            <Match when={props.draft.kind === "channel" ? props.draft : undefined}>
                {(draft) => {
                    const topic = createMemo((): string => {
                        const {channel_id, topic} = draft();
                        if (topic !== "") {
                            return topic;
                        }
                        const channel =
                            channel_id === undefined ? undefined : find_channel(state, channel_id);
                        // As Zulip, which can name the empty topic
                        // only in a channel that allows it.
                        return can_use_empty_topic(state, channel)
                            ? get_final_topic_display_name("", state.realm)
                            : $t({defaultMessage: "No topic entered"});
                    });
                    return (
                        <UnsentChannelHeader
                            channel_id={draft().channel_id}
                            unknown_channel={$t({defaultMessage: "No channel selected"})}
                            topic={topic()}
                            is_empty_topic={draft().topic === ""}
                            date={date_text()}
                        />
                    );
                }}
            </Match>
            <Match when={props.draft.kind === "dm" ? props.draft : undefined}>
                {(draft) => (
                    <UnsentDirectMessageHeader
                        user_ids={draft().user_ids}
                        label={dm_label(draft().user_ids)}
                        is_unknown={draft().user_ids.length === 0}
                        date={date_text()}
                    />
                )}
            </Match>
        </Switch>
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
    const {state} = use_app();
    const updated_at = (): number => props.entry.draft.updated_at / 1000;
    return (
        // As in Zulip, clicking the draft restores it.
        <article
            class={[
                "recipient-block unsent-message-card draft-card",
                {"draft-card-selected": props.selected},
            ]}
            tabindex="0"
            data-draft-id={props.entry.draft_id}
            aria-label={$t({defaultMessage: "Draft"})}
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
            <UnsentMessage
                sender_id={state.current_user_id}
                time={
                    <span
                        class="draft-card-time"
                        data-tooltip={format_exact_time(
                            updated_at(),
                            state.user_settings.twenty_four_hour_time,
                        )}
                    >
                        {format_message_time(
                            updated_at(),
                            state.user_settings.twenty_four_hour_time,
                        )}
                    </span>
                }
                controls={
                    <>
                        {/* For screen readers and the Tab key. Others
                            click the draft. */}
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
                        <CopyButton
                            class="draft-copy-button"
                            text={props.entry.draft.content}
                            label={$t({defaultMessage: "Copy draft"})}
                            size="bar"
                        />
                        <IconButton
                            class="draft-delete-button"
                            label={$t({defaultMessage: "Delete draft"})}
                            icon={TrashIcon}
                            size="bar"
                            tone="danger"
                            data-tooltip-hotkey="Backspace"
                            onClick={() => {
                                props.on_delete();
                            }}
                        />
                        <button
                            type="button"
                            role="checkbox"
                            class="icon-button icon-button-bar draft-select-button"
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
                    </>
                }
            >
                <DraftContent
                    content={props.entry.draft.content}
                    channel_id={
                        props.entry.draft.kind === "channel"
                            ? props.entry.draft.channel_id
                            : undefined
                    }
                />
            </UnsentMessage>
        </article>
    );
}
