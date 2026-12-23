// A bot's choices, such as a trivia bot's answers, as in
// zulip/zulip's web/src/zform.ts (Apache-2.0): each button sends the
// bot the choice's reply.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {sender_mention} from "../compose/compose_reply.ts";
import {Button} from "../controls/button.tsx";
import {asked_to_log_in} from "../login/login_prompt.ts";
import {sorted_other_user_ids} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import type {Choices} from "./widget_data.ts";

export function ChoicesWidget(props: {choices: Choices; message: Message}): JSX.Element {
    const {state, actions} = use_app();

    // As the web app's transmit.reply_message: to the message's
    // conversation, mentioning the bot where others read along.
    async function send_reply(reply: string): Promise<void> {
        if (asked_to_log_in(state)) {
            return;
        }
        const message = props.message;
        try {
            await (message.type === "private"
                ? actions.send_message(
                      {
                          kind: "dm",
                          user_ids: sorted_other_user_ids(
                              message.recipient_ids,
                              state.current_user_id,
                          ),
                      },
                      reply,
                  )
                : actions.send_message(
                      {kind: "channel", channel_id: message.stream_id, topic: message.topic},
                      `${sender_mention(message, state)} ${reply}`,
                  ));
        } catch {
            // The message stays in the feed, marked as failed.
        }
    }

    return (
        <div class="message-widget choices-widget">
            <h4 class="widget-title">{props.choices.heading}</h4>
            <ul class="widget-choices">
                <For each={props.choices.choices}>
                    {(choice) => (
                        <li class="widget-choice">
                            <Button
                                variant="secondary"
                                size="small"
                                onClick={() => {
                                    void send_reply(choice.reply);
                                }}
                            >
                                {choice.short_name}
                            </Button>
                            <span class="widget-choice-name">{choice.long_name}</span>
                        </li>
                    )}
                </For>
            </ul>
        </div>
    );
}
