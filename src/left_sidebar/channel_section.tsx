// A section of the left sidebar's channels: the pinned ones, a folder's,
// or the others, as zulip/zulip's stream_list.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {section_count_display, shared_unread_counts} from "../state/unread_counts.ts";

import {use_channel_list} from "./channel_list_context.ts";
import {ChannelRow, ChannelRows} from "./channel_row.tsx";
import type {ChannelSection} from "./channel_sort.ts";
import "./left_sidebar.css";
import {CountMarks} from "./sidebar_row_parts.tsx";
import {SidebarSection} from "./sidebar_section.tsx";

export function ChannelSectionView(props: {
    section: ChannelSection;
    collapsed: boolean;
    on_toggle: () => void;
    // Whether the muted and inactive channels show too.
    shows_hidden_channels: boolean;
    on_toggle_hidden_channels: () => void;
    is_searching: boolean;
    action?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const list = use_channel_list();
    const {counts, mentions} = shared_unread_counts(state);
    const section = (): ChannelSection => props.section;
    const channels_count = (channels: readonly Channel[]): CountDisplay =>
        section_count_display(
            counts(),
            mentions(),
            channels.map((channel) => channel.stream_id),
            state.user_settings.web_stream_unreads_count_display_policy,
        );
    const hidden_channels = (): Channel[] => [
        ...section().muted_channels,
        ...section().inactive_channels,
    ];
    // Pinned sections show their muted channels; others keep
    // muted and inactive channels behind a toggle, except while
    // filtering.
    const hides_channels = (): boolean =>
        section().id !== "pinned" && !props.is_searching && hidden_channels().length > 0;
    const showing_hidden = (): boolean => !hides_channels() || props.shows_hidden_channels;
    const toggle_label = (): string => {
        const muted = section().muted_channels.length;
        const inactive = section().inactive_channels.length;
        if (muted > 0 && inactive > 0) {
            return $t({defaultMessage: "{count} inactive or muted"}, {count: muted + inactive});
        }
        if (muted > 0) {
            return $t({defaultMessage: "{count} muted"}, {count: muted});
        }
        return $t({defaultMessage: "{count} inactive"}, {count: inactive});
    };
    // The rows of the hidden channels would show their mentions.
    const hidden_channels_count = (): CountDisplay => ({
        ...channels_count(hidden_channels()),
        is_muted: true,
        mention: "none",
    });
    const current_hidden_channel = (): Channel | undefined =>
        showing_hidden()
            ? undefined
            : hidden_channels().find((channel) => channel.stream_id === list.current_channel_id());
    const current_channel = (): Channel | undefined =>
        [...section().channels, ...hidden_channels()].find(
            (channel) => channel.stream_id === list.current_channel_id(),
        );
    return (
        <SidebarSection
            title={section().title}
            kind="folder"
            class="left-sidebar-channel-section"
            count={channels_count([...section().channels, ...hidden_channels()])}
            collapsed={props.collapsed}
            on_toggle={() => {
                props.on_toggle();
            }}
            action={props.action}
            pinned_rows={
                <Show when={current_channel()}>
                    {(channel) => (
                        <ul class="left-sidebar-list">
                            <ChannelRow channel={channel()} />
                        </ul>
                    )}
                </Show>
            }
        >
            <ul class="left-sidebar-list">
                <ChannelRows channels={section().channels} />
                <Show when={hides_channels()}>
                    <li class="left-sidebar-item">
                        <button
                            type="button"
                            class="left-sidebar-row left-sidebar-more-row left-sidebar-hidden-channels-toggle"
                            aria-expanded={showing_hidden() ? "true" : "false"}
                            onClick={() => {
                                props.on_toggle_hidden_channels();
                            }}
                        >
                            <span class="row-name">{toggle_label()}</span>
                            <Show when={!showing_hidden()}>
                                <CountMarks display={hidden_channels_count()} />
                            </Show>
                        </button>
                    </li>
                </Show>
                <ChannelRows channels={showing_hidden() ? hidden_channels() : []} />
                <Show when={current_hidden_channel()}>
                    {(channel) => <ChannelRow channel={channel()} />}
                </Show>
            </ul>
        </SidebarSection>
    );
}
