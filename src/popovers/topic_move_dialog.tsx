// The "Move topic" and "Rename topic" dialog that the topic popover
// opens, as the web app's
// stream_popover.build_move_topic_to_stream_popover: the whole topic
// moves, to the channel and topic the user picks.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show} from "solid-js";

import {MoveForm} from "../message_actions/move_messages_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {can_move_topic} from "../state/message_permissions.ts";

import {current_narrow, moving_topic, stop_topic_move} from "./topic_actions.ts";

export function TopicMoveDialog(): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={moving_topic()} keyed>
            {(topic) => (
                <Show when={get_channel_info(state, topic.channel_id)}>
                    {(channel) => (
                        <Portal>
                            <MoveForm
                                from={{stream_id: topic.channel_id, topic: topic.topic}}
                                message={undefined}
                                only_topic_edit={!can_move_topic(state, channel())}
                                narrow={current_narrow(state)}
                                on_close={stop_topic_move}
                            />
                        </Portal>
                    )}
                </Show>
            )}
        </Show>
    );
}
