// The channels beside the one that is open, to go from one to the next.

import "./channel_side_list.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, onSettled} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {FilterField} from "../controls/filter_field.tsx";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CheckIcon, ChevronDownIcon, ChevronLeftIcon} from "../icons.tsx";
import {ChoiceMenuButton} from "../popovers/choice_menu_button.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed, subscription_color} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";

import {
    browse_channels,
    channels_of_rows,
    count_channels,
    rows_by_folder,
} from "./browse_channels.ts";
import type {ChannelRowProps} from "./channel_list_rows.tsx";
import {ChannelListItem, ChannelListRows, focus_channel_row} from "./channel_list_rows.tsx";
import type {ChannelListState} from "./channel_list_state.ts";
import {remembered_tab} from "./channel_settings_pane.tsx";
import {use_channel_list_hotkeys} from "./channels_list_hotkeys.ts";
import type {ChannelsTab} from "./channels_route.ts";
import {channels_settings_edit_url, channels_settings_section_url} from "./channels_route.ts";

function tab_label(tab: ChannelsTab): string {
    switch (tab) {
        case "subscribed":
            return $t({defaultMessage: "Subscribed"});
        case "available":
            return $t({defaultMessage: "Available"});
    }
    return $t({defaultMessage: "All"});
}

function SideRow(
    props: ChannelRowProps & {is_open: boolean; marks_subscribed: boolean},
): JSX.Element {
    const {state} = use_app();
    let link: HTMLAnchorElement | undefined;
    // A link to the channel shows its row.
    onSettled(() => {
        if (props.is_open) {
            link?.focus();
        }
    });
    // Rows chosen with Up and Down stay in view.
    createEffect(
        () => props.is_open,
        (is_open) => {
            if (is_open) {
                link?.scrollIntoView?.({block: "nearest"});
            }
        },
    );
    return (
        <ChannelListItem
            channel={props.channel}
            aria-posinset={props["aria-posinset"]}
            aria-setsize={props["aria-setsize"]}
            class={["channel-side-row", {"is-open": props.is_open}]}
        >
            <a
                ref={(element) => {
                    link = element;
                }}
                class="channel-side-link"
                href={channels_settings_edit_url(props.channel, remembered_tab())}
                aria-current={props.is_open ? "true" : undefined}
            >
                <span
                    class="channel-side-icon"
                    style={{
                        "--color-channel": vivid_channel_color(
                            subscription_color(state, props.channel.stream_id),
                        ),
                    }}
                >
                    <ChannelIcon class="channel-sign" channel={props.channel} />
                </span>
                <span dir="auto" class="channel-side-name">
                    {props.channel.name}
                </span>
                <Show
                    when={props.marks_subscribed && is_subscribed(state, props.channel.stream_id)}
                >
                    <CheckIcon class="channel-side-check" />
                    <span class="visually-hidden">{$t({defaultMessage: "Subscribed"})}</span>
                </Show>
            </a>
        </ChannelListItem>
    );
}

export function ChannelSideList(props: {
    list: ChannelListState;
    open_id: number;
    dialog: () => HTMLDialogElement | undefined;
}): JSX.Element {
    const {state} = use_app();
    const is_searching = (): boolean => props.list.text().trim() !== "";
    // What is typed looks through all channels, as the user may be done
    // with those of the tab.
    const shown_tab = (): ChannelsTab =>
        is_searching() && !is_current_user_guest(state) ? "all" : props.list.tab();
    const rows = createMemo(() =>
        rows_by_folder(
            state,
            browse_channels(state, {
                tab: shown_tab(),
                filter: props.list.text(),
                archived: props.list.filters.archived(),
                always_show: props.list.kept_ids(),
            }),
        ),
    );
    const channels = createMemo(() => channels_of_rows(rows()));
    const counts = createMemo(() =>
        count_channels(state, {folder: "any", archived: props.list.filters.archived()}),
    );
    const tabs = (): ChannelsTab[] =>
        is_current_user_guest(state) ? ["subscribed"] : ["subscribed", "available", "all"];

    let filter_input: HTMLInputElement | undefined;
    let list_element: HTMLUListElement | undefined;
    use_channel_list_hotkeys({
        dialog: props.dialog,
        tab: () => props.list.tab(),
        set_tab: props.list.set_tab,
        channels,
        selected: () => channels().find((channel) => channel.stream_id === props.open_id),
        select(channel) {
            window.location.hash = channels_settings_edit_url(channel, remembered_tab());
            focus_channel_row(list_element, channel.stream_id);
        },
        filter_input: () => filter_input,
        focus_row(channel_id) {
            focus_channel_row(list_element, channel_id);
        },
        on_toggle(channel) {
            props.list.toggle_subscription(channel);
        },
    });

    return (
        <div class="channel-side">
            <a
                class="channel-side-back"
                href={channels_settings_section_url(props.list.tab())}
                data-tooltip={$t({defaultMessage: "Browse channels"})}
            >
                <ChevronLeftIcon class="channel-side-back-icon" />
                {$t({defaultMessage: "All channels"})}
            </a>
            <FilterField
                class="channel-side-filter"
                value={props.list.text()}
                placeholder={$t({defaultMessage: "Search all channels"})}
                label={$t({defaultMessage: "Filter channels"})}
                input_ref={(element) => {
                    filter_input = element;
                }}
                on_input={props.list.set_text}
            />
            <Show when={!is_searching()}>
                <ChoiceMenuButton
                    class="channel-list-menu channel-side-tab"
                    menu_label={$t({defaultMessage: "Channel lists"})}
                    placement="bottom-start"
                    choices={tabs().map((value) => ({value, label: tab_label(value)}))}
                    current={props.list.tab()}
                    on_choose={props.list.set_tab}
                >
                    <span class="channel-list-menu-label">{tab_label(props.list.tab())}</span>
                    <span class="channel-side-count">
                        {intl.formatNumber(counts()[props.list.tab()])}
                    </span>
                    <ChevronDownIcon class="channel-list-menu-icon" />
                </ChoiceMenuButton>
            </Show>
            <Show
                when={channels().length > 0}
                fallback={
                    <p class="channel-side-empty">
                        {is_searching()
                            ? $t({defaultMessage: "No channels match your filter."})
                            : $t({defaultMessage: "No channels to show."})}
                    </p>
                }
            >
                <ChannelListRows
                    ref={(element) => {
                        list_element = element;
                    }}
                    class="channel-side-rows"
                    rows={rows()}
                    channel_count={channels().length}
                    current_id={props.open_id}
                    folder_height={1.1}
                >
                    {(row) => (
                        <SideRow
                            {...row}
                            is_open={row.channel.stream_id === props.open_id}
                            marks_subscribed={shown_tab() !== "subscribed"}
                        />
                    )}
                </ChannelListRows>
            </Show>
        </div>
    );
}
