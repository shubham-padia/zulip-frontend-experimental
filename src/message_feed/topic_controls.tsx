// The topic's actions, as the controls of Zulip's recipient bar:
// edit the topic, resolve or unresolve it, copy a link to it, its
// visibility policy and its menu.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {copy_conversation_link} from "../copy_conversation_link.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {
    CheckLineIcon,
    EditLineIcon,
    ExternalLinkIcon,
    LinkLineIcon,
    MoreVerticalIcon,
} from "../icons.tsx";
import {use_message_actions} from "../message_actions/message_actions.ts";
import {narrow_link} from "../narrow_url.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {is_resolving, toggle_resolve_topic} from "../popovers/topic_actions.ts";
import {is_resolved} from "../resolved_topic.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, get_channel_info} from "../state/channel_info.ts";
import {can_resolve_topics, is_topic_editable} from "../state/message_permissions.ts";
import type {ChannelMessage} from "../state/types.ts";
import {get_topic_visibility_policy} from "../state/user_topics.ts";
import {VisibilityPolicyButton} from "../views/view_menu.tsx";

import {RecipientHeaderButton} from "./recipient_header_button.tsx";
import "../controls/icon_button.css";

export function TopicControls(props: {
    message: ChannelMessage;
    topic_url: string;
    // Starts renaming the topic in place.
    on_edit: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const message_actions = use_message_actions();
    const subscription = createMemo(() => state.channels[props.message.stream_id]);
    const is_known_channel = (): boolean =>
        find_channel(state, props.message.stream_id) !== undefined;
    let menu_button: HTMLButtonElement | undefined;
    const topic = (): {channel_id: number; topic: string} => ({
        channel_id: props.message.stream_id,
        topic: props.message.topic,
    });
    const resolved = (): boolean => is_resolved(props.message.topic);
    // General chat cannot be resolved.
    const may_resolve = (): boolean => {
        const current = get_channel_info(state, props.message.stream_id);
        return (
            props.message.topic !== "" &&
            current !== undefined &&
            can_resolve_topics(state, current)
        );
    };
    const resolve_label = (): string =>
        resolved()
            ? $t({defaultMessage: "Mark as unresolved"})
            : $t({defaultMessage: "Mark as resolved"});

    // As the web app's resolve button, through the block's first
    // message; Frosted shows a resolved topic's toggle as on.
    function toggle_resolved(): void {
        const was_resolved = resolved();
        void (async () => {
            try {
                await toggle_resolve_topic(state, actions, topic(), props.message.id);
            } catch {
                message_actions?.show_notice(
                    was_resolved
                        ? $t({defaultMessage: "Could not unresolve topic"})
                        : $t({defaultMessage: "Could not resolve topic"}),
                    "failed",
                );
            }
        })();
    }

    function copy_link(): void {
        const url = narrow_link(state.realm.realm_url, props.topic_url);
        void (async () => {
            try {
                await copy_conversation_link(state, url, topic());
                message_actions?.show_notice($t({defaultMessage: "Copied!"}), "done");
            } catch {
                message_actions?.show_notice(
                    $t({defaultMessage: "Could not copy the link."}),
                    "failed",
                );
            }
        })();
    }

    return (
        <span class="recipient-header-controls icon-button-strip">
            {/* As Zulip's recipient bar, the links that linkifiers
                make of the topic, such as an issue number. */}
            <For each={props.message.topic_links ?? []}>
                {(link) => (
                    <a
                        class="icon-button icon-button-bar recipient-header-topic-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={$t({defaultMessage: "Open {text}"}, {text: link.text})}
                        data-tooltip={$t({defaultMessage: "Open {text}"}, {text: link.text})}
                    >
                        <ExternalLinkIcon class="icon-button-icon" />
                    </a>
                )}
            </For>
            <Show when={message_actions !== undefined && is_topic_editable(state, props.message)}>
                <RecipientHeaderButton
                    class="recipient-header-edit-topic"
                    label={$t({defaultMessage: "Edit topic"})}
                    icon={EditLineIcon}
                    on_click={() => {
                        props.on_edit();
                    }}
                />
            </Show>
            <Show when={may_resolve()}>
                <RecipientHeaderButton
                    class={[
                        "recipient-header-resolve",
                        {"recipient-header-control-on": resolved()},
                    ]}
                    label={resolve_label()}
                    icon={CheckLineIcon}
                    pressed={resolved()}
                    disabled={is_resolving(topic())}
                    on_click={toggle_resolved}
                />
            </Show>
            <RecipientHeaderButton
                class="recipient-header-copy-link"
                label={$t({defaultMessage: "Copy link to topic"})}
                icon={LinkLineIcon}
                on_click={copy_link}
            />
            <Show when={!state.is_spectator && subscription()}>
                {(current) => (
                    <VisibilityPolicyButton
                        policy={get_topic_visibility_policy(
                            state,
                            props.message.stream_id,
                            props.message.topic,
                        )}
                        channel={current()}
                        on_change={(policy) => {
                            void report_failure(
                                state,
                                actions.set_topic_visibility_policy(
                                    props.message.stream_id,
                                    props.message.topic,
                                    policy,
                                ),
                            );
                        }}
                    />
                )}
            </Show>
            {/* As Zulip's recipient bar, archived channels, and those
                the user is not subscribed to, keep the topic menu,
                without the visibility policy. */}
            <Show when={is_known_channel()}>
                <RecipientHeaderButton
                    ref={(element) => {
                        menu_button = element;
                    }}
                    class="recipient-header-topic-menu"
                    label={$t({defaultMessage: "Topic actions"})}
                    icon={MoreVerticalIcon}
                    menu_open={is_popover_open_from(menu_button)}
                    on_click={(event) => {
                        toggle_popover({
                            kind: "topic",
                            channel_id: props.message.stream_id,
                            topic: props.message.topic,
                            anchor: event.currentTarget,
                            placement: "bottom-start",
                        });
                    }}
                />
            </Show>
        </span>
    );
}
