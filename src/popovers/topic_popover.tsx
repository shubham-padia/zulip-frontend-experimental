// The menu of a topic, as zulip/zulip's
// left_sidebar_topic_actions_popover.hbs (Apache-2.0), with the items
// this client supports, in the Frosted look. Its visibility picker
// is a segmented control, as Frosted's .seg. It opens from the
// topic's row in the left sidebar and from its recipient headers.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {
    CheckIcon,
    CheckXIcon,
    EditIcon,
    FollowIcon,
    InheritIcon,
    Link2Icon,
    LinkIcon,
    MarkAsReadIcon,
    MarkAsUnreadIcon,
    MoveIcon,
    MuteIcon,
    SparklesIcon,
    StarIcon,
    TrashIcon,
    UnmuteIcon,
} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {VisibilityPolicy} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";

import {ignore_failure, narrow_link} from "./channel_popover.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import {toggle_popover} from "./popover_state.ts";
import {
    current_narrow,
    start_topic_move,
    start_topic_summary,
    toggle_topic_resolved,
} from "./topic_actions.ts";
import type {TopicPopoverItem} from "./topic_popover_data.ts";
import {topic_popover_data} from "./topic_popover_data.ts";
import "./topic_popover.css";

type TopicPopoverView = "menu" | "confirm_unstar" | "confirm_delete";

type IconComponent = (props: {class: string}) => JSX.Element;

function visibility_label(policy: VisibilityPolicy | undefined): string {
    switch (policy) {
        case "muted":
            return $t({defaultMessage: "Mute"});
        case "unmuted":
            return $t({defaultMessage: "Unmute"});
        case "followed":
            return $t({defaultMessage: "Follow"});
    }
    return $t({defaultMessage: "Default"});
}

function visibility_icon(policy: VisibilityPolicy | undefined): IconComponent {
    switch (policy) {
        case "muted":
            return MuteIcon;
        case "unmuted":
            return UnmuteIcon;
        case "followed":
            return FollowIcon;
    }
    return InheritIcon;
}

function item_label(item: TopicPopoverItem): string {
    switch (item) {
        case "summarize":
            return $t({defaultMessage: "Summarize recent messages"});
        case "unstar_all":
            return $t({defaultMessage: "Unstar all messages in topic"});
        case "mark_as_read":
            return $t({defaultMessage: "Mark all messages as read"});
        case "mark_as_unread":
            return $t({defaultMessage: "Mark all messages as unread"});
        case "view_links":
            return $t({defaultMessage: "View links"});
        case "copy_link":
            return $t({defaultMessage: "Copy link to topic"});
        case "move":
            return $t({defaultMessage: "Move topic"});
        case "rename":
            return $t({defaultMessage: "Rename topic"});
        case "resolve":
            return $t({defaultMessage: "Mark as resolved"});
        case "unresolve":
            return $t({defaultMessage: "Mark as unresolved"});
    }
    return $t({defaultMessage: "Delete topic"});
}

function item_icon(item: TopicPopoverItem): IconComponent {
    switch (item) {
        case "summarize":
            return SparklesIcon;
        case "unstar_all":
            return StarIcon;
        case "mark_as_read":
            return MarkAsReadIcon;
        case "mark_as_unread":
            return MarkAsUnreadIcon;
        case "view_links":
            return Link2Icon;
        case "copy_link":
            return LinkIcon;
        case "move":
            return MoveIcon;
        case "rename":
            return EditIcon;
        case "resolve":
            return CheckIcon;
        case "unresolve":
            return CheckXIcon;
    }
    return TrashIcon;
}

export function TopicPopover(props: {
    channel_id: number;
    topic: string;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const [view, set_view] = createSignal<TopicPopoverView>("menu");
    // The popover closes before the view changes.
    const narrow_on_screen = untrack(() => current_narrow(state));
    const data = createMemo(() =>
        topic_popover_data(state, props.channel_id, props.topic, narrow_on_screen),
    );
    const display_name = (): string => topic_display_name(props.topic, state.realm);
    const topic_narrow = (): Narrow => ({
        kind: "topic",
        channel_id: props.channel_id,
        topic: props.topic,
    });
    let popover_root: HTMLElement | undefined;

    // A new view focuses its first item, as the menu did.
    function show_view(next: TopicPopoverView): void {
        set_view(next);
        queueMicrotask(() => {
            popover_root
                ?.closest(".popover-menu")
                ?.querySelector<HTMLElement>(".popover-menu-item")
                ?.focus();
        });
    }

    function run(item: TopicPopoverItem): void {
        const topic = {channel_id: props.channel_id, topic: props.topic};
        switch (item) {
            case "summarize":
                start_topic_summary(topic);
                return;
            case "unstar_all":
                show_view("confirm_unstar");
                return;
            case "mark_as_read":
                void ignore_failure(actions.mark_narrow_as_read(topic_narrow()));
                return;
            case "mark_as_unread":
                void ignore_failure(actions.mark_narrow_as_unread(topic_narrow()));
                return;
            case "view_links":
                // The links popover takes the menu's place, at its
                // anchor.
                toggle_popover({
                    kind: "topic_links",
                    channel_id: props.channel_id,
                    topic: props.topic,
                    anchor: props.anchor,
                    placement: props.placement,
                });
                return;
            case "copy_link":
                void navigator.clipboard.writeText(
                    narrow_link(state.realm.realm_url, narrow_to_hash(topic_narrow(), url_context)),
                );
                return;
            case "move":
            case "rename":
                start_topic_move(topic);
                return;
            case "resolve":
            case "unresolve":
                void ignore_failure(toggle_topic_resolved(state, actions, topic));
                return;
            case "delete":
                show_view("confirm_delete");
        }
    }

    return (
        <Show when={data()}>
            {(shown) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={display_name()}
                    role="menu"
                    class="topic-popover"
                    on_close={props.on_close}
                >
                    <div
                        ref={(element) => {
                            popover_root = element;
                        }}
                        class={[
                            "popover-menu-header",
                            "topic-popover-header",
                            {"topic-popover-header-empty": props.topic === ""},
                        ]}
                    >
                        {display_name()}
                    </div>
                    <PopoverMenuSeparator />
                    <Switch>
                        <Match when={view() === "menu"}>
                            {/* Archived channels have no visibility
                                picker, so their first group follows the
                                header without another separator. */}
                            <Show when={shown().visibility_options.length > 0}>
                                <div
                                    class="topic-visibility-picker"
                                    role="group"
                                    aria-label={$t({defaultMessage: "Topic visibility"})}
                                >
                                    <For each={shown().visibility_options}>
                                        {(option) => {
                                            const Icon = visibility_icon(option);
                                            return (
                                                <button
                                                    type="button"
                                                    class="popover-menu-item topic-visibility-option"
                                                    role="menuitemradio"
                                                    aria-checked={
                                                        option === shown().visibility_policy
                                                            ? "true"
                                                            : "false"
                                                    }
                                                    aria-label={visibility_label(option)}
                                                    data-tooltip={visibility_label(option)}
                                                    onClick={() => {
                                                        void ignore_failure(
                                                            actions.set_topic_visibility_policy(
                                                                props.channel_id,
                                                                props.topic,
                                                                option,
                                                            ),
                                                        );
                                                    }}
                                                >
                                                    <Icon class="popover-menu-item-icon" />
                                                </button>
                                            );
                                        }}
                                    </For>
                                </div>
                            </Show>
                            <Show when={shown().is_topic_empty}>
                                <Show when={shown().visibility_options.length > 0}>
                                    <PopoverMenuSeparator />
                                </Show>
                                <p class="topic-popover-empty">
                                    {$t({defaultMessage: "There are no messages in this topic."})}
                                </p>
                            </Show>
                            <For each={shown().groups}>
                                {(group, index) => (
                                    <>
                                        <Show
                                            when={
                                                index() > 0 || shown().visibility_options.length > 0
                                            }
                                        >
                                            <PopoverMenuSeparator />
                                        </Show>
                                        <For each={group}>
                                            {(item) => {
                                                const Icon = item_icon(item);
                                                return (
                                                    <PopoverMenuItem
                                                        icon={
                                                            <Icon class="popover-menu-item-icon" />
                                                        }
                                                        label={item_label(item)}
                                                        danger={item === "delete"}
                                                        keep_open={
                                                            item === "delete" ||
                                                            item === "view_links" ||
                                                            item === "unstar_all"
                                                        }
                                                        on_click={() => {
                                                            run(item);
                                                        }}
                                                    />
                                                );
                                            }}
                                        </For>
                                    </>
                                )}
                            </For>
                        </Match>
                        <Match when={view() === "confirm_unstar"}>
                            <div
                                class="popover-menu-confirm"
                                role="group"
                                aria-label={$t({defaultMessage: "Unstar messages in topic"})}
                            >
                                <p class="popover-menu-confirm-question">
                                    {$t(
                                        {
                                            defaultMessage:
                                                "Are you sure you want to unstar all messages in #{channel_name} > {topic}?",
                                        },
                                        {
                                            channel_name:
                                                find_channel(state, props.channel_id)?.name ?? "",
                                            topic: display_name(),
                                        },
                                    )}
                                </p>
                                <p class="topic-popover-confirm-text">
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                                <div class="popover-menu-confirm-buttons">
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button"
                                        role="menuitem"
                                        data-keep-open=""
                                        onClick={() => {
                                            show_view("menu");
                                        }}
                                    >
                                        {$t({defaultMessage: "Cancel"})}
                                    </button>
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button popover-menu-confirm-button-primary"
                                        role="menuitem"
                                        onClick={() => {
                                            void ignore_failure(
                                                actions.unstar_all_messages_in_topic(
                                                    props.channel_id,
                                                    props.topic,
                                                ),
                                            );
                                        }}
                                    >
                                        {$t({defaultMessage: "Confirm"})}
                                    </button>
                                </div>
                            </div>
                        </Match>
                        <Match when={view() === "confirm_delete"}>
                            <div
                                class="popover-menu-confirm"
                                role="group"
                                aria-label={$t({defaultMessage: "Confirm delete topic"})}
                            >
                                <p class="popover-menu-confirm-question">
                                    {$t(
                                        {
                                            defaultMessage:
                                                "Are you sure you want to permanently delete {topic}?",
                                        },
                                        {topic: display_name()},
                                    )}
                                </p>
                                <p class="topic-popover-confirm-text">
                                    {$t({
                                        defaultMessage:
                                            "Deleting a topic will immediately remove it and its messages for everyone. Other users may find this confusing, especially if they had received an email or push notification related to the deleted messages.",
                                    })}
                                </p>
                                <div class="popover-menu-confirm-buttons">
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button"
                                        role="menuitem"
                                        data-keep-open=""
                                        onClick={() => {
                                            show_view("menu");
                                        }}
                                    >
                                        {$t({defaultMessage: "Cancel"})}
                                    </button>
                                    <button
                                        type="button"
                                        class="popover-menu-item popover-menu-confirm-button popover-menu-confirm-button-danger"
                                        role="menuitem"
                                        onClick={() => {
                                            void ignore_failure(
                                                actions.delete_topic(props.channel_id, props.topic),
                                            );
                                        }}
                                    >
                                        {$t({defaultMessage: "Delete"})}
                                    </button>
                                </div>
                            </div>
                        </Match>
                    </Switch>
                </Popover>
            )}
        </Show>
    );
}
