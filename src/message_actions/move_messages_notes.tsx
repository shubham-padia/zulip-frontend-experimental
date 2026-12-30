// What the dialog that moves messages says about the move.

import "../controls/noted_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import type {MoveTimeLimit} from "../api/messages.ts";
import {can_subscribe_others} from "../channels/channel_permissions.ts";
import {$t, intl} from "../i18n.ts";
import {TriangleAlertIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {get_channel_info} from "../state/channel_info.ts";
import {$t_jsx} from "../t_jsx.tsx";

// Naming more people than this would take too much room.
const MAX_NAMED_PARTICIPANTS = 5;

// As the web app's unsubscribed_participants_warning_banner.hbs.
export function UnsubscribedParticipantsWarning(props: {
    user_ids: number[];
    channel: ReturnType<typeof get_channel_info>;
    // Whether only one message moves, rather than a conversation.
    single_message: boolean;
    on_subscribe: () => void;
}): JSX.Element {
    const {state} = use_app();
    const few = (): boolean => props.user_ids.length <= MAX_NAMED_PARTICIPANTS;
    const text = (): JSX.Element => {
        const tags = {
            "z-stream": () => <strong>{`#${props.channel?.name ?? ""}`}</strong>,
            "z-user-names": () => (
                <>
                    {"("}
                    <strong>
                        {intl.formatList(
                            props.user_ids.map((user_id) => state.users[user_id]?.full_name ?? ""),
                        )}
                    </strong>
                    {")"}
                </>
            ),
        };
        if (props.single_message) {
            return $t_jsx(
                {
                    defaultMessage:
                        "Message sender <z-user-names></z-user-names> is not subscribed to <z-stream></z-stream>.",
                },
                tags,
            );
        }
        return few()
            ? $t_jsx(
                  {
                      defaultMessage:
                          "Some topic participants <z-user-names></z-user-names> are not subscribed to <z-stream></z-stream>.",
                  },
                  tags,
              )
            : $t_jsx(
                  {
                      defaultMessage:
                          "{unsubscribed_participants_count} topic participants are not subscribed to <z-stream></z-stream>.",
                  },
                  {...tags, unsubscribed_participants_count: String(props.user_ids.length)},
              );
    };
    return (
        <div class="message-move-unsubscribed noted-field-warning" role="status">
            <TriangleAlertIcon class="field-note-icon" />
            <span class="message-move-unsubscribed-text">{text()}</span>
            <Show when={props.channel !== undefined && can_subscribe_others(state, props.channel)}>
                <button
                    type="button"
                    class="message-move-subscribe"
                    onClick={() => {
                        props.on_subscribe();
                    }}
                >
                    {few()
                        ? $t({defaultMessage: "Subscribe them"})
                        : $t({defaultMessage: "Subscribe all of them"})}
                </button>
            </Show>
        </div>
    );
}

// As the web app's confirm_moving_messages modal.
export function PartialMoveText(props: {limit: MoveTimeLimit}): JSX.Element {
    return (
        <>
            <p>
                {$t({
                    defaultMessage:
                        "You do not have permission to move some of the messages in this topic. Contact a moderator to move all messages.",
                })}
            </p>
            <p>
                {$t(
                    {
                        defaultMessage:
                            "Do you still want to move the latest {total_messages_allowed_to_move, plural, one {message} other {# messages}}?",
                    },
                    {total_messages_allowed_to_move: props.limit.total_messages_allowed_to_move},
                )}
            </p>
            <p>
                {$t(
                    {
                        defaultMessage:
                            "{messages_not_allowed_to_move, plural, one {# message} other {# messages}} will remain in the current topic.",
                    },
                    {
                        messages_not_allowed_to_move:
                            props.limit.total_messages_in_topic -
                            props.limit.total_messages_allowed_to_move,
                    },
                )}
            </p>
        </>
    );
}

// How many messages move. Without the whole topic at hand, the count
// is not exact.
export function MovedCount(props: {count: number; exact: boolean}): JSX.Element {
    return (
        <p class="message-move-count">
            {props.exact
                ? $t(
                      {
                          defaultMessage:
                              "{count, plural, one {# message} other {# messages}} will be moved.",
                      },
                      {count: props.count},
                  )
                : $t(
                      {
                          defaultMessage:
                              "At least {count, plural, one {# message} other {# messages}} will be moved.",
                      },
                      {count: props.count},
                  )}
        </p>
    );
}
