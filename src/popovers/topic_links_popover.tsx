// The links to and from a topic, as zulip/zulip's
// left_sidebar_topic_links_popover.hbs and cross_conversation_link.hbs
// (Apache-2.0), in the Frosted look. The topic menu's "View links"
// opens it in the menu's place.

import "./topic_links_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowDownLeftIcon, ArrowUpRightIcon, ChannelIcon, MessageSquareIcon} from "../icons.tsx";
import {encode_hash_component, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";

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
        const topic_hash = narrow_to_hash(
            {kind: "topic", channel_id: link.channel_id, topic: link.topic},
            url_context,
        );
        if (link.message_id === undefined) {
            return topic_hash;
        }
        const operator = link.kind === "message" ? "near" : "with";
        return `${topic_hash}/${operator}/${encode_hash_component(String(link.message_id))}`;
    }

    function LinkList(list_props: {links: TopicLink[]}): JSX.Element {
        return (
            <For each={list_props.links}>
                {(link) => (
                    <Show when={state.channels[link.channel_id]}>
                        {(channel) => (
                            <a
                                class="popover-menu-item topic-links-item"
                                role="menuitem"
                                href={link_hash(link)}
                            >
                                <ChannelIcon class="popover-menu-item-icon" channel={channel()} />
                                <span class="popover-menu-item-label">
                                    {channel().name}
                                    <span class="topic-links-separator" aria-hidden="true">
                                        {" › "}
                                    </span>
                                    <span
                                        class={{
                                            "topic-links-empty-topic": link.topic === "",
                                        }}
                                    >
                                        {link.topic === ""
                                            ? state.realm.realm_empty_topic_display_name
                                            : link.topic}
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
