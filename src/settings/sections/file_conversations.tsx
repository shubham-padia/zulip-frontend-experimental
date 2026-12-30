// The conversations that an uploaded file is in, each a link to the
// message.

import "../../icons.css";
import "./file_conversations.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {vivid_channel_color} from "../../channel_color.ts";
import {ConversationPictures} from "../../conversation_pictures.tsx";
import {$t, intl} from "../../i18n.ts";
import {ChannelIcon} from "../../icons.tsx";
import {message_hash} from "../../message_link.ts";
import {get_recipient_names, is_conversation_with_self} from "../../people.ts";
import {use_app} from "../../state/app_context.ts";
import {find_channel, subscription_color} from "../../state/channel_info.ts";
import {make_narrow_url_context} from "../../state/narrow_url_context.ts";
import type {ChannelMessage, DirectMessage} from "../../state/types.ts";
import {get_final_topic_display_name} from "../../topics.ts";

import type {MessageLookup} from "./message_lookup.ts";

function ChannelConversation(props: {message: ChannelMessage}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.message.stream_id));
    return (
        <>
            <span
                class="file-conversation-channel"
                style={{
                    "--color-channel": vivid_channel_color(
                        subscription_color(state, props.message.stream_id),
                    ),
                }}
            >
                <ChannelIcon class="channel-sign" channel={channel()} />
                <span dir="auto" class="file-conversation-channel-name">
                    {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
                </span>
            </span>
            <span
                dir="auto"
                class={[
                    "file-conversation-topic",
                    {"file-conversation-topic-empty": props.message.topic === ""},
                ]}
            >
                {get_final_topic_display_name(props.message.topic, state.realm)}
            </span>
        </>
    );
}

function DirectConversation(props: {message: DirectMessage}): JSX.Element {
    const {state} = use_app();
    const names = (): string =>
        is_conversation_with_self(props.message.recipient_ids, state)
            ? $t({defaultMessage: "Messages with yourself"})
            : intl.formatList(get_recipient_names(props.message.recipient_ids, state), {
                  style: "long",
                  type: "unit",
              });
    return (
        <>
            <ConversationPictures
                user_ids={props.message.recipient_ids}
                class="file-conversation-pictures"
            />
            <span dir="auto" class="file-conversation-people">
                {names()}
            </span>
        </>
    );
}

function FileConversation(props: {message_id: number; lookup: MessageLookup}): JSX.Element {
    const {state} = use_app();
    createEffect(
        () => ({
            message_id: props.message_id,
            is_missing: state.messages[props.message_id] === undefined,
        }),
        ({message_id, is_missing}) => {
            if (is_missing) {
                props.lookup.request([message_id]);
            }
        },
    );
    const found = createMemo(() => props.lookup.find(props.message_id));
    const message = createMemo(() => {
        const result = found();
        return result === "loading" ? undefined : result;
    });
    const channel_message = (): ChannelMessage | undefined => {
        const current = message();
        return current?.type === "stream" ? current : undefined;
    };
    const direct_message = (): DirectMessage | undefined => {
        const current = message();
        return current?.type === "private" ? current : undefined;
    };
    return (
        <a
            class={["file-conversation", {"file-conversation-loading": found() === "loading"}]}
            href={
                message() === undefined
                    ? `#narrow/id/${props.message_id}`
                    : message_hash(message()!, make_narrow_url_context(state))
            }
        >
            <Switch fallback={`#${props.message_id}`}>
                <Match when={channel_message()}>
                    {(current) => <ChannelConversation message={current()} />}
                </Match>
                <Match when={direct_message()}>
                    {(current) => <DirectConversation message={current()} />}
                </Match>
            </Switch>
        </a>
    );
}

// The first message, and the others once the user asks for them.
export function FileConversations(props: {
    message_ids: readonly number[];
    lookup: MessageLookup;
}): JSX.Element {
    const [shows_all, set_shows_all] = createSignal(false);
    const shown_ids = (): readonly number[] =>
        shows_all() ? props.message_ids : props.message_ids.slice(0, 1);
    const more_label = (): string =>
        $t(
            {
                defaultMessage:
                    "{count, plural, one {Show # more message} other {Show # more messages}}",
            },
            {count: props.message_ids.length - 1},
        );
    return (
        <Show
            when={props.message_ids.length > 0}
            fallback={
                <span class="file-conversation-none">{$t({defaultMessage: "In no message"})}</span>
            }
        >
            <span class={["file-conversations", {"file-conversations-all": shows_all()}]}>
                <For each={shown_ids()}>
                    {(message_id) => (
                        <FileConversation message_id={message_id} lookup={props.lookup} />
                    )}
                </For>
                <Show when={!shows_all() && props.message_ids.length > 1}>
                    <button
                        type="button"
                        dir="ltr"
                        class="file-conversations-more"
                        aria-label={more_label()}
                        data-tooltip={more_label()}
                        onClick={(event) => {
                            const links = event.currentTarget.parentElement;
                            set_shows_all(true);
                            // The button goes, and the focus with it.
                            queueMicrotask(() => {
                                const [first, second = first] =
                                    links?.querySelectorAll<HTMLElement>(".file-conversation") ??
                                    [];
                                second?.focus();
                            });
                        }}
                    >
                        +{props.message_ids.length - 1}
                    </button>
                </Show>
            </span>
        </Show>
    );
}
