// The title of a direct message conversation, with its people.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {ConversationIcon} from "../conversation_icon.tsx";
import {$t, $t_parts, intl} from "../i18n.ts";
import {BotIcon} from "../icons.tsx";
import {sorted_other_user_ids} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {DirectMessage} from "../state/types.ts";

import {ConversationPicture} from "./conversation_people.tsx";
import {direct_message_recipients} from "./direct_message_recipients.ts";

// The other participants' names, as recipient_row.hbs's
// z-user-names: a bot's name has a bot icon, and a guest's is marked
// where the organization asks for it.
function DirectMessageRecipients(props: {recipient_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    const recipients = createMemo(() => direct_message_recipients(props.recipient_ids, state));
    return (
        <For each={recipients()}>
            {(recipient, index) => (
                <>
                    {recipient.name}
                    <Show when={recipient.is_bot}>
                        <span
                            class="recipient-header-dm-bot"
                            role="img"
                            aria-label={$t({defaultMessage: "Bot"})}
                        >
                            <BotIcon class="recipient-header-dm-bot-icon" />
                        </span>
                    </Show>
                    <Show when={recipient.is_guest}>
                        {"\u{A0}"}
                        <i class="recipient-header-dm-guest">{$t({defaultMessage: "(guest)"})}</i>
                    </Show>
                    {index() < recipients().length - 1 ? ", " : ""}
                </>
            )}
        </For>
    );
}

// The people of a direct message conversation, above its messages.
export function DirectMessageHeader(props: {
    // The block's first message.
    message: DirectMessage;
    // The narrow the feed shows.
    narrow: Narrow;
    is_title?: boolean | undefined;
    date?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const with_self = createMemo(() =>
        is_conversation_with_self(props.message.recipient_ids, state),
    );
    // Zulip joins these names with commas.
    const names = createMemo(() =>
        intl.formatList(get_recipient_names(props.message.recipient_ids, state), {
            style: "long",
            type: "unit",
        }),
    );
    const tooltip = createMemo(() => {
        if (props.narrow.kind === "dm") {
            return undefined;
        }
        return with_self()
            ? $t({defaultMessage: "Go to direct messages with yourself"})
            : $t(
                  {defaultMessage: "Go to direct messages with {display_reply_to_for_tooltip}"},
                  {display_reply_to_for_tooltip: names()},
              );
    });
    const url = createMemo(() =>
        narrow_to_hash(
            {
                kind: "dm",
                user_ids: sorted_other_user_ids(props.message.recipient_ids, state.current_user_id),
            },
            make_narrow_url_context(state),
        ),
    );
    return (
        <div class="recipient-header recipient-header-dm">
            <Show
                when={props.is_title}
                fallback={
                    <ConversationIcon
                        user_ids={props.message.recipient_ids}
                        class="recipient-header-dm-icon"
                    />
                }
            >
                <ConversationPicture user_ids={props.message.recipient_ids} />
            </Show>
            <a
                class="recipient-header-dm-label text-selectable-link"
                href={url()}
                draggable="false"
                data-tooltip={tooltip()}
                data-tooltip-hotkey="S"
            >
                <Show when={!with_self()} fallback={$t({defaultMessage: "Messages with yourself"})}>
                    {$t_parts<JSX.Element>(
                        {defaultMessage: "You and {recipients}"},
                        {
                            recipients: (
                                <DirectMessageRecipients
                                    recipient_ids={props.message.recipient_ids}
                                />
                            ),
                        },
                    )}
                </Show>
            </a>
            {props.date}
        </div>
    );
}
