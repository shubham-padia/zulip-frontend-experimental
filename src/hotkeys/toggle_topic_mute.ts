// Muting a topic with Shift+M, as zulip/zulip's
// user_topics_ui.toggle_topic_visibility_policy (Apache-2.0).

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {$t} from "../i18n.ts";
import type {AppActions, AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {toggled_visibility_policy} from "../views/views_util.ts";

import {hotkey_feedback} from "./hotkey_feedback.ts";
import {hotkey_name} from "./hotkey_name.ts";
import {report_failure} from "./report_failure.ts";

// Says that it muted a topic, whose messages may disappear, since
// the user may have pressed the key by mistake.
export async function toggle_topic_mute(
    state: AppState,
    actions: Pick<AppActions, "set_topic_visibility_policy">,
    channel_id: number,
    topic: string,
): Promise<void> {
    const feedback = hotkey_feedback(state);
    async function set_policy(policy: ReturnType<typeof toggled_visibility_policy>): Promise<void> {
        const done = await report_failure(
            state,
            actions.set_topic_visibility_policy(channel_id, topic, policy),
        );
        if (!done) {
            return;
        }
        if (policy === undefined) {
            feedback.hide();
        } else if (policy === "muted") {
            feedback.show({
                kind: "done",
                title: $t({defaultMessage: "Topic muted"}),
                text: $t(
                    {defaultMessage: "You have muted {channel_name} > {topic_name}."},
                    {
                        channel_name: state.channels[channel_id]?.name ?? "",
                        topic_name: get_final_topic_display_name(topic, state.realm),
                    },
                ),
                action: {
                    label: $t({defaultMessage: "Undo mute"}),
                    run() {
                        void set_policy(undefined);
                    },
                },
            });
        }
    }
    await set_policy(toggled_visibility_policy(state, channel_id, topic));
}

// Shift+M on a topic's row in Inbox and Recent conversations, as the
// web app's toggle_topic_visibility_policy hotkey. Returns whether it
// changed the topic.
export function toggle_focused_topic_mute(
    event: KeyboardEvent,
    state: AppState,
    actions: Pick<AppActions, "set_topic_visibility_policy">,
): boolean {
    const target = event.target;
    if (hotkey_name(event, has_mac_keyboard()) !== "Shift+M" || !(target instanceof HTMLElement)) {
        return false;
    }
    const row = target.closest<HTMLElement>("[data-channel-id][data-topic]");
    const channel_id = Number(row?.dataset["channelId"]);
    const topic = row?.dataset["topic"];
    if (topic === undefined || state.channels[channel_id] === undefined) {
        return false;
    }
    event.preventDefault();
    void toggle_topic_mute(state, actions, channel_id, topic);
    return true;
}
