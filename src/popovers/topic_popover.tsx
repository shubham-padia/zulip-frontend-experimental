// The menu of a topic in the left sidebar, as zulip/zulip's
// left_sidebar_topic_actions_popover.hbs (Apache-2.0), with the items
// this client supports, in the Frosted look. Its visibility picker
// is a segmented control, as Frosted's .seg.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {
    FollowIcon,
    InheritIcon,
    LinkIcon,
    MarkAsReadIcon,
    MuteIcon,
    UnmuteIcon,
} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {VisibilityPolicy} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

import {ignore_failure, narrow_link} from "./channel_popover.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import "./topic_popover.css";

type VisibilityOption = {
    policy: VisibilityPolicy | undefined;
    label: string;
    icon: (props: {class: string}) => JSX.Element;
};

export function TopicPopover(props: {
    channel_id: number;
    topic: string;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const channel = createMemo(() => state.channels[props.channel_id]);
    const policy = (): VisibilityPolicy | undefined =>
        get_visibility_policy(state, props.channel_id, props.topic);
    const unread_count = (): number =>
        state.unread_topic_counts[props.channel_id]?.[props.topic.toLowerCase()] ?? 0;
    const display_name = (): string =>
        props.topic === "" ? state.realm.realm_empty_topic_display_name : props.topic;

    const mute: VisibilityOption = {
        policy: "muted",
        label: $t({defaultMessage: "Mute"}),
        icon: MuteIcon,
    };
    const inherit: VisibilityOption = {
        policy: undefined,
        label: $t({defaultMessage: "Default"}),
        icon: InheritIcon,
    };
    const unmute: VisibilityOption = {
        policy: "unmuted",
        label: $t({defaultMessage: "Unmute"}),
        icon: UnmuteIcon,
    };
    const follow: VisibilityOption = {
        policy: "followed",
        label: $t({defaultMessage: "Follow"}),
        icon: FollowIcon,
    };
    // As in Zulip, "Unmute" is offered only where it differs from
    // the default: in a muted channel, or for an unmuted topic.
    const options = createMemo((): VisibilityOption[] =>
        channel()?.is_muted === true || policy() === "unmuted"
            ? [mute, inherit, unmute, follow]
            : [mute, inherit, follow],
    );

    return (
        <Show when={channel()}>
            <Popover
                anchor={props.anchor}
                placement={props.placement}
                label={display_name()}
                role="menu"
                class="topic-popover"
                on_close={props.on_close}
            >
                <div
                    class={[
                        "popover-menu-header",
                        "topic-popover-header",
                        {"topic-popover-header-empty": props.topic === ""},
                    ]}
                >
                    {display_name()}
                </div>
                <PopoverMenuSeparator />
                <div
                    class="topic-visibility-picker"
                    role="group"
                    aria-label={$t({defaultMessage: "Topic visibility"})}
                >
                    <For each={options()}>
                        {(option) => (
                            <button
                                type="button"
                                class="popover-menu-item topic-visibility-option"
                                role="menuitemradio"
                                aria-checked={option.policy === policy() ? "true" : "false"}
                                aria-label={option.label}
                                title={option.label}
                                onClick={() => {
                                    void ignore_failure(
                                        actions.set_topic_visibility_policy(
                                            props.channel_id,
                                            props.topic,
                                            option.policy,
                                        ),
                                    );
                                }}
                            >
                                <option.icon class="popover-menu-item-icon" />
                            </button>
                        )}
                    </For>
                </div>
                <PopoverMenuSeparator />
                <Show when={unread_count() > 0}>
                    <PopoverMenuItem
                        icon={<MarkAsReadIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Mark all messages as read"})}
                        on_click={() => {
                            void ignore_failure(
                                actions.mark_narrow_as_read({
                                    kind: "topic",
                                    channel_id: props.channel_id,
                                    topic: props.topic,
                                }),
                            );
                        }}
                    />
                </Show>
                <PopoverMenuItem
                    icon={<LinkIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Copy link to topic"})}
                    on_click={() => {
                        void navigator.clipboard.writeText(
                            narrow_link(
                                state.realm.realm_url,
                                narrow_to_hash(
                                    {
                                        kind: "topic",
                                        channel_id: props.channel_id,
                                        topic: props.topic,
                                    },
                                    url_context,
                                ),
                            ),
                        );
                    }}
                />
            </Popover>
        </Show>
    );
}
