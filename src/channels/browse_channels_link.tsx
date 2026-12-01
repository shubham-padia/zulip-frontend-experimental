// The left sidebar's ways into the Channels overlay, as the web
// app's left_sidebar.hbs and subscribe_to_more_streams.hbs: a button
// beside the channels heading, and a link below the channels.

import "./browse_channels_link.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {browse_channels} from "./browse_channels.ts";
import {channels_tab_hash} from "./channels_route.ts";

export function BrowseChannelsButton(): JSX.Element {
    const label = (): string => $t({defaultMessage: "Browse channels"});
    return (
        <a
            class="browse-channels-button"
            href={channels_tab_hash("all")}
            aria-label={label()}
            title={label()}
        >
            <PlusIcon class="browse-channels-button-icon" />
        </a>
    );
}

export function BrowseChannelsLink(): JSX.Element {
    const {state} = use_app();
    const available_count = createMemo(
        () => browse_channels(state, {tab: "available", filter: ""}).length,
    );
    return (
        <Show when={available_count() > 0}>
            <a
                class="left-sidebar-row left-sidebar-more-row browse-channels-link"
                href={channels_tab_hash("available")}
            >
                {$t(
                    {
                        defaultMessage:
                            "{count, plural, one {Browse # more channel} other {Browse # more channels}}",
                    },
                    {count: available_count()},
                )}
            </a>
        </Show>
    );
}
