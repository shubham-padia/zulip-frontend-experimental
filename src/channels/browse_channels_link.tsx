// The left sidebar's ways into the Channels overlay, as the web
// app's left_sidebar.hbs and subscribe_to_more_streams.hbs: a button
// beside the channels heading, and a link below the channels.

import "./browse_channels_link.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {IconButtonLink} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";

import {browse_channels} from "./browse_channels.ts";
import {can_create_channels} from "./channel_permissions.ts";
import {
    channels_settings_section_url,
    new_channel_hash,
    new_channel_in_folder_hash,
} from "./channels_route.ts";

// As the web app's plus icon, it creates a channel; for users who
// may not, it browses them instead. Beside a folder's heading, the
// new channel starts in the folder.
export function BrowseChannelsButton(props: {folder_id?: number | undefined}): JSX.Element {
    const {state} = use_app();
    const can_create = (): boolean => can_create_channels(state);
    const label = (): string =>
        can_create()
            ? $t({defaultMessage: "Create a channel"})
            : $t({defaultMessage: "Browse channels"});
    const href = (): string => {
        if (!can_create()) {
            return channels_settings_section_url("all");
        }
        return props.folder_id === undefined
            ? new_channel_hash
            : new_channel_in_folder_hash(props.folder_id);
    };
    return (
        <IconButtonLink
            icon={PlusIcon}
            size="small"
            class={[
                "browse-channels-button",
                {
                    "browse-channels-button-folder": props.folder_id !== undefined && can_create(),
                },
            ]}
            href={href()}
            label={label()}
        />
    );
}

// As in the web app, guests have no such link.
export function BrowseChannelsLink(): JSX.Element {
    const {state} = use_app();
    const available_count = createMemo(() =>
        is_current_user_guest(state)
            ? 0
            : browse_channels(state, {tab: "available", filter: ""}).length,
    );
    return (
        <Show
            when={available_count() > 0}
            fallback={
                <Show when={can_create_channels(state)}>
                    <a
                        class="left-sidebar-row left-sidebar-more-row browse-channels-link"
                        href={new_channel_hash}
                    >
                        {$t({defaultMessage: "Create a channel"})}
                    </a>
                </Show>
            }
        >
            <a
                class="left-sidebar-row left-sidebar-more-row browse-channels-link"
                href={channels_settings_section_url("available")}
            >
                {/* Zulip translates the two as texts of their own. */}
                {available_count() === 1
                    ? $t({defaultMessage: "Browse 1 more channel"})
                    : $t(
                          {defaultMessage: "Browse {count} more channels"},
                          {count: available_count()},
                      )}
            </a>
        </Show>
    );
}
