// The tabs and the sorting above the list of the Channels overlay.

import "../controls/sign_choices.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";
import {UsersIcon} from "../icons.tsx";
import {SegmentedLinks} from "../layout/segmented_tabs.tsx";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";

import type {ChannelSort} from "./browse_channels.ts";
import {SortByNameIcon, TrafficIcon} from "./channels_overlay_icons.tsx";
import type {ChannelsTab} from "./channels_route.ts";
import {channels_settings_section_url} from "./channels_route.ts";

// As the web app's stream_sorter_toggle: icon buttons that sort the
// list by name, subscribers or weekly traffic.
export function SortToggle(props: {
    sort: ChannelSort;
    on_change: (sort: ChannelSort) => void;
}): JSX.Element {
    const options = (): {sort: ChannelSort; label: string; icon: JSX.Element}[] => [
        {
            sort: "name",
            label: $t({defaultMessage: "Sort by name"}),
            icon: <SortByNameIcon class="sign-choice-icon" />,
        },
        {
            sort: "subscribers",
            label: $t({defaultMessage: "Sort by number of subscribers"}),
            icon: <UsersIcon class="sign-choice-icon" />,
        },
        {
            sort: "weekly_traffic",
            label: $t({defaultMessage: "Sort by estimated weekly traffic"}),
            icon: <TrafficIcon class="sign-choice-icon" />,
        },
    ];
    return (
        <div class="sign-choices" role="group" aria-label={$t({defaultMessage: "Sort"})}>
            <For each={options()}>
                {(option) => (
                    <button
                        type="button"
                        class="sign-choice channels-overlay-sort-button"
                        aria-label={option.label}
                        data-tooltip={option.label}
                        aria-pressed={props.sort === option.sort ? "true" : "false"}
                        onClick={() => {
                            props.on_change(option.sort);
                        }}
                    >
                        {option.icon}
                    </button>
                )}
            </For>
        </div>
    );
}

export function ChannelsTabs(props: {tab: ChannelsTab}): JSX.Element {
    const {state} = use_app();
    // As in the web app, guests see only their own channels.
    const is_guest = (): boolean => is_current_user_guest(state);
    const own_only = (): {disabled: boolean; disabled_reason: string} => ({
        disabled: is_guest(),
        disabled_reason: $t({
            defaultMessage: "You can only view channels that you are subscribed to.",
        }),
    });
    return (
        <SegmentedLinks<ChannelsTab>
            class="channels-overlay-tabs"
            label={$t({defaultMessage: "Channel lists"})}
            value={props.tab}
            tabs={[
                {
                    key: "subscribed",
                    label: $t({defaultMessage: "Subscribed"}),
                    href: channels_settings_section_url("subscribed"),
                },
                {
                    key: "available",
                    label: $t({defaultMessage: "Available"}),
                    href: channels_settings_section_url("available"),
                    ...own_only(),
                },
                {
                    key: "all",
                    label: $t({defaultMessage: "All"}),
                    href: channels_settings_section_url("all"),
                    ...own_only(),
                },
            ]}
        />
    );
}
