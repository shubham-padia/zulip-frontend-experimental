// The channel that already has the name chosen for another one, which
// the forms to create and to rename a channel tell the user about.

import "./channel_name_conflict.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

import {can_change_permissions_requiring_metadata_access} from "./channel_permissions.ts";
import {channel_settings_hash} from "./channels_route.ts";

// Channel names are unique regardless of case.
export function find_by_name(channels: ChannelInfo[], name: string): ChannelInfo | undefined {
    const key = name.toLowerCase();
    return channels.find((channel) => channel.name.toLowerCase() === key);
}

export function find_channel_by_name(state: AppState, name: string): ChannelInfo | undefined {
    return find_by_name(
        [
            ...Object.values(state.channels),
            ...Object.values(state.unsubscribed_channels),
            ...Object.values(state.archived_channels),
        ],
        name,
    );
}

// As the web app's channel_name_conflict_error.hbs, with a link to the
// channel that has the name.
export function ChannelNameConflict(props: {
    channel: ChannelInfo;
    // Such as to close the dialog that is over the channel.
    on_follow?: () => void;
    on_rename: () => void;
}): JSX.Element {
    const {state} = use_app();
    const link = (chunks: JSX.Element[]): JSX.Element => (
        <a
            class="channel-name-conflict-link"
            href={channel_settings_hash(props.channel, "general")}
            onClick={() => {
                props.on_follow?.();
            }}
        >
            {chunks}
        </a>
    );
    return (
        <Show
            when={props.channel.is_archived}
            fallback={rich_t(
                {defaultMessage: "A <z-link>channel</z-link> with this name already exists."},
                {"z-link": link},
            )}
        >
            {rich_t(
                {
                    defaultMessage:
                        "An <z-link>archived channel</z-link> with this name already exists.",
                },
                {"z-link": link},
            )}{" "}
            <Show when={can_change_permissions_requiring_metadata_access(state, props.channel)}>
                <button
                    type="button"
                    class="channel-name-conflict-rename"
                    onClick={() => {
                        props.on_rename();
                    }}
                >
                    {$t({defaultMessage: "Rename it"})}
                </button>
            </Show>
        </Show>
    );
}
