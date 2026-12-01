// The buttons on a channel message block's header, as Frosted's
// recipient bar: resolve or unresolve the topic, copy its link,
// follow it, and open its menu. Resolving moves the topic, as the
// web app's resolve button on its recipient bar does, through the
// block's first message.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {BellIcon, BellRingIcon, CheckIcon, LinkIcon, MoreVerticalIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {ignore_failure, narrow_link} from "../popovers/channel_popover.tsx";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {is_resolving, toggle_topic_resolved} from "../popovers/topic_actions.ts";
import {is_resolved} from "../resolved_topic.ts";
import {use_app} from "../state/app_context.ts";
import {can_resolve_topics} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelMessage} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

import "./recipient_header_buttons.css";

export function RecipientHeaderButtons(props: {message: ChannelMessage}): JSX.Element {
    const {state, actions} = use_app();
    const topic = (): {channel_id: number; topic: string} => ({
        channel_id: props.message.stream_id,
        topic: props.message.topic,
    });
    const channel = createMemo(() => state.channels[props.message.stream_id]);
    const resolved = (): boolean => is_resolved(props.message.topic);
    const followed = (): boolean =>
        get_visibility_policy(state, props.message.stream_id, props.message.topic) === "followed";
    const resolve_label = (): string =>
        resolved()
            ? $t({defaultMessage: "Mark as unresolved"})
            : $t({defaultMessage: "Mark as resolved"});
    const follow_label = (): string =>
        followed() ? $t({defaultMessage: "Unfollow topic"}) : $t({defaultMessage: "Follow topic"});
    let menu_button: HTMLButtonElement | undefined;

    return (
        // The buttons act on a subscribed channel's topic only.
        <Show when={channel()}>
            {(shown_channel) => (
                <span class="recipient-header-buttons">
                    <Show
                        when={
                            props.message.topic !== "" && can_resolve_topics(state, shown_channel())
                        }
                    >
                        <button
                            type="button"
                            class={[
                                "recipient-header-button",
                                {"recipient-header-button-on": resolved()},
                            ]}
                            aria-label={resolve_label()}
                            title={resolve_label()}
                            aria-pressed={resolved() ? "true" : "false"}
                            disabled={is_resolving(topic())}
                            onClick={() => {
                                void ignore_failure(
                                    toggle_topic_resolved(
                                        state,
                                        actions,
                                        topic(),
                                        props.message.id,
                                    ),
                                );
                            }}
                        >
                            <CheckIcon class="recipient-header-button-icon" />
                        </button>
                    </Show>
                    <button
                        type="button"
                        class="recipient-header-button"
                        aria-label={$t({defaultMessage: "Copy link to topic"})}
                        title={$t({defaultMessage: "Copy link to topic"})}
                        onClick={() => {
                            void navigator.clipboard.writeText(
                                narrow_link(
                                    state.realm.realm_url,
                                    narrow_to_hash(
                                        {kind: "topic", ...topic()},
                                        make_narrow_url_context(state),
                                    ),
                                ),
                            );
                        }}
                    >
                        <LinkIcon class="recipient-header-button-icon" />
                    </button>
                    <button
                        type="button"
                        class={[
                            "recipient-header-button",
                            {"recipient-header-button-on": followed()},
                        ]}
                        aria-label={follow_label()}
                        title={follow_label()}
                        aria-pressed={followed() ? "true" : "false"}
                        onClick={() => {
                            void ignore_failure(
                                actions.set_topic_visibility_policy(
                                    props.message.stream_id,
                                    props.message.topic,
                                    followed() ? undefined : "followed",
                                ),
                            );
                        }}
                    >
                        <Show
                            when={followed()}
                            fallback={<BellIcon class="recipient-header-button-icon" />}
                        >
                            <BellRingIcon class="recipient-header-button-icon" />
                        </Show>
                    </button>
                    <button
                        ref={(element) => {
                            menu_button = element;
                        }}
                        type="button"
                        class="recipient-header-button recipient-header-button-keep"
                        aria-label={$t({defaultMessage: "Topic actions"})}
                        title={$t({defaultMessage: "Topic actions"})}
                        aria-haspopup="menu"
                        aria-expanded={is_popover_open_from(menu_button) ? "true" : "false"}
                        onClick={(event) => {
                            toggle_popover({
                                kind: "topic",
                                ...topic(),
                                anchor: event.currentTarget,
                                placement: "bottom-end",
                            });
                        }}
                    >
                        <MoreVerticalIcon class="recipient-header-button-icon" />
                    </button>
                </span>
            )}
        </Show>
    );
}
