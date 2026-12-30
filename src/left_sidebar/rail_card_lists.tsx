// What the cards beside the narrow sidebar list: all channels, by their
// sections, and the most recent direct message conversations.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {BrowseChannelsLink} from "../channels/browse_channels_link.tsx";
import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

import {ChannelLink, create_channel_count} from "./channel_link.tsx";
import {sort_channel_sections} from "./channel_sort.ts";
import {active_conversation_key, get_dm_list} from "./dm_list_data.ts";
import {DmRow} from "./dm_row.tsx";
import {open_clicked_channel} from "./open_clicked_channel.ts";
import {sidebar_narrow} from "./sidebar_narrow.ts";
import {UnreadCount} from "./sidebar_row_parts.tsx";

function RailChannelRow(props: {
    channel: Channel;
    narrow: Narrow | undefined;
    is_current: boolean;
}): JSX.Element {
    const app = use_app();
    const count = create_channel_count(() => props.channel);
    return (
        <li
            class={[
                "left-sidebar-item",
                "channel-item",
                {
                    "is-active": props.is_current,
                    "is-muted": props.channel.is_muted,
                    "has-unread": count().count > 0,
                },
            ]}
            style={{"--color-sidebar-channel": vivid_channel_color(props.channel.color)}}
        >
            <ChannelLink
                channel={props.channel}
                narrow={props.narrow}
                is_current={props.is_current}
                count={count()}
                on_open={(channel_id) => {
                    void open_clicked_channel(channel_id, app, () => props.narrow);
                }}
            />
        </li>
    );
}

export function RailChannels(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const sections = createMemo(() => sort_channel_sections(state));
    const current_channel_id = createMemo(() => sidebar_narrow(props.narrow, state)?.channel_id);
    return (
        <>
            <For each={sections()} keyed={(section) => section.id}>
                {(section) => (
                    <section>
                        <h2 class="rail-card-heading">{section().title}</h2>
                        <ul class="left-sidebar-list">
                            <LazyRows
                                each={[
                                    ...section().channels,
                                    ...section().muted_channels,
                                    ...section().inactive_channels,
                                ]}
                                row_key={(channel) => channel.stream_id}
                                always_draw={(channel) =>
                                    channel.stream_id === current_channel_id()
                                }
                                as="li"
                            >
                                {(channel) => (
                                    <RailChannelRow
                                        channel={channel()}
                                        narrow={props.narrow}
                                        is_current={channel().stream_id === current_channel_id()}
                                    />
                                )}
                            </LazyRows>
                        </ul>
                    </section>
                )}
            </For>
            <Show when={!state.is_spectator}>
                <BrowseChannelsLink />
            </Show>
        </>
    );
}

export function RailDirectMessages(props: {
    narrow: Narrow | undefined;
    // The whole sidebar has all the conversations.
    on_show_all: () => void;
}): JSX.Element {
    const {state} = use_app();
    const list = createMemo(() =>
        get_dm_list(state, {
            active_key: active_conversation_key(props.narrow, state),
            show_all: false,
            search_term: "",
        }),
    );
    return (
        <>
            <h2 class="rail-card-heading">{$t({defaultMessage: "Direct messages"})}</h2>
            <ul class="left-sidebar-list">
                <For each={list().items} keyed={(item) => item.key}>
                    {(item) => <DmRow item={item()} />}
                </For>
            </ul>
            <Show when={list().items.length === 0}>
                <p class="left-sidebar-empty">
                    {$t({defaultMessage: "You have no direct messages yet!"})}
                </p>
            </Show>
            <Show when={list().has_more}>
                <button
                    type="button"
                    class="left-sidebar-row left-sidebar-more-row left-sidebar-more-dms"
                    onClick={() => {
                        props.on_show_all();
                    }}
                >
                    <span class="row-name">{$t({defaultMessage: "More conversations"})}</span>
                    <UnreadCount count={list().more_unread_count} />
                </button>
            </Show>
        </>
    );
}
