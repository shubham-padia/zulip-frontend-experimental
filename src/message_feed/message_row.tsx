import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message, User} from "../state/types.ts";

import {MessageReactions} from "./message_reactions.tsx";
import {format_full_time, format_message_time} from "./time_format.ts";
import "./message_row.css";

// As Zulip's people.small_avatar_url: without an avatar URL, the
// server's /avatar/{user_id} redirects to the user's avatar.
export function avatar_url(message: Message, sender: User | undefined): string {
    return message.avatar_url ?? sender?.avatar_url ?? `/avatar/${message.sender_id}`;
}

function EditedNotice(): JSX.Element {
    return <span class="message-edited-notice">{$t({defaultMessage: "(edited)"})}</span>;
}

export function MessageRow(props: {
    message: Message;
    // Whether this message starts a sender run, and so shows the
    // sender's avatar, name and the time.
    include_sender: boolean;
    ref?: (element: HTMLDivElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const sender = createMemo(() => state.users[props.message.sender_id]);
    const is_edited = createMemo(() => props.message.last_edit_timestamp !== undefined);

    return (
        <div
            ref={props.ref}
            class={[
                "message-row",
                {
                    "message-row-includes-sender": props.include_sender,
                    "message-row-local-echo": props.message.is_local_echo,
                },
            ]}
            data-message-id={props.message.id}
        >
            <Show
                when={props.include_sender}
                fallback={
                    <Show when={is_edited()}>
                        <span class="message-left-column">
                            <EditedNotice />
                        </span>
                    </Show>
                }
            >
                <img
                    class="message-avatar"
                    src={avatar_url(props.message, sender())}
                    alt=""
                    loading="lazy"
                    width="35"
                    height="35"
                />
                <span class="message-sender">
                    <span class="message-sender-name">
                        {sender()?.full_name ?? props.message.sender_full_name}
                    </span>
                    <Show when={is_edited()}>
                        <EditedNotice />
                    </Show>
                </span>
            </Show>
            <time
                class="message-time"
                datetime={new Date(props.message.timestamp * 1000).toISOString()}
                title={format_full_time(
                    props.message.timestamp,
                    state.user_settings.twenty_four_hour_time,
                )}
            >
                {format_message_time(
                    props.message.timestamp,
                    state.user_settings.twenty_four_hour_time,
                )}
            </time>
            <div class="message-body">
                <RenderedContent message={props.message} />
                <MessageReactions message={props.message} />
            </div>
        </div>
    );
}
