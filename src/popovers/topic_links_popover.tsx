// The links to and from a topic, as zulip/zulip's
// left_sidebar_topic_links_popover.hbs and cross_conversation_link.hbs
// (Apache-2.0), in the Frosted look. The topic menu's "View links"
// opens it in the menu's place.

import "./topic_links_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowDownLeftIcon, ArrowUpRightIcon, ChannelIcon, MessageSquareIcon} from "../icons.tsx";
import {type Narrow, narrow_near_hash, narrow_permalink_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {topic_display_name} from "../topics.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import type {TopicLink} from "./topic_links_data.ts";
import {topic_links_from, topic_links_to} from "./topic_links_data.ts";

export function TopicLinksPopover(props: {
    channel_id: number;
    topic: string;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const links_from = createMemo(() => topic_links_from(state, props.channel_id, props.topic));
    const links_to = createMemo(() => topic_links_to(state, props.channel_id, props.topic));

    // As the web app's links: a message link goes near the message,
    // and a topic link anchored on a message goes to the topic with
    // it.
    function link_hash(link: TopicLink): string {
        const narrow: Narrow = {kind: "topic", channel_id: link.channel_id, topic: link.topic};
        return link.kind === "message" && link.message_id !== undefined
            ? narrow_near_hash(narrow, link.message_id, url_context)
            : narrow_permalink_hash(narrow, link.message_id, url_context);
    }

    function LinkList(list_props: {links: TopicLink[]}): JSX.Element {
        return (
            <For each={list_props.links}>
                {(link) => (
                    <Show when={find_channel(state, link.channel_id)}>
                        {(channel) => (
                            <a
                                class="popover-menu-item topic-links-item"
                                role="menuitem"
                                href={link_hash(link)}
                            >
                                <ChannelIcon class="popover-menu-item-icon" channel={channel()} />
                                <span dir="auto" class="popover-menu-item-label">
                                    {channel().name}
                                    <span class="topic-links-separator" aria-hidden="true">
                                        {" › "}
                                    </span>
                                    <span
                                        class={{
                                            "topic-links-empty-topic": link.topic === "",
                                        }}
                                    >
                                        {topic_display_name(link.topic, state.realm)}
                                    </span>
                                </span>
                                <Show when={link.kind === "message"}>
                                    <MessageSquareIcon class="topic-links-message-icon" />
                                </Show>
                            </a>
                        )}
                    </Show>
                )}
            </For>
        );
    }

    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Links"})}
            role="menu"
            class="topic-links-popover"
            on_close={props.on_close}
        >
            <Show when={links_from().length > 0}>
                <div class="popover-menu-header topic-links-title">
                    <ArrowUpRightIcon class="topic-links-title-icon" />
                    {$t({defaultMessage: "Links to"})}
                </div>
                <PopoverMenuSeparator />
                <LinkList links={links_from()} />
            </Show>
            <Show when={links_to().length > 0}>
                <Show when={links_from().length > 0}>
                    <PopoverMenuSeparator />
                </Show>
                <div class="popover-menu-header topic-links-title">
                    <ArrowDownLeftIcon class="topic-links-title-icon" />
                    {$t({defaultMessage: "Linked from"})}
                </div>
                <PopoverMenuSeparator />
                <LinkList links={links_to()} />
            </Show>
        </Popover>
    );
}
