// The channels to browse, in the whole Channels overlay: what each is
// for, how large it is, and a button to subscribe.

import "./channel_directory.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, onSettled} from "solid-js";

import {Button, ButtonLink} from "../controls/button.tsx";
import {FilterField} from "../controls/filter_field.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";
import {ChevronDownIcon, HashtagIcon, PlusIcon} from "../icons.tsx";
import {TabLinks} from "../layout/tabs.tsx";
import {ChoiceMenuButton} from "../popovers/choice_menu_button.tsx";
import type {PopoverChoice} from "../popovers/popover_choices.tsx";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

import type {ArchivedFilter, ChannelListRow, ChannelSort} from "./browse_channels.ts";
import {
    browse_channels,
    channel_rows,
    channels_of_rows,
    count_channels,
    rows_by_folder,
} from "./browse_channels.ts";
import {ChannelDirectoryRow} from "./channel_directory_row.tsx";
import {ChannelListRows, focus_channel_row, focused_channel_id} from "./channel_list_rows.tsx";
import type {ChannelListState} from "./channel_list_state.ts";
import {can_create_channels} from "./channel_permissions.ts";
import type {ChannelListFilters} from "./channels_list_filters.ts";
import {use_channel_list_hotkeys} from "./channels_list_hotkeys.ts";
import type {ChannelsTab, FolderFilter} from "./channels_route.ts";
import {channels_settings_section_url, new_channel_hash} from "./channels_route.ts";
import {folder_filter_name} from "./folder_filter.ts";

function sort_label(sort: ChannelSort): string {
    switch (sort) {
        case "subscribers":
            return $t({defaultMessage: "Sort by number of subscribers"});
        case "weekly_traffic":
            return $t({defaultMessage: "Sort by estimated weekly traffic"});
    }
    return $t({defaultMessage: "Sort by name"});
}

function archived_label(archived: ArchivedFilter): string {
    switch (archived) {
        case "archived":
            return $t({defaultMessage: "Archived channels"});
        case "all":
            return $t({defaultMessage: "Archived and non-archived"});
    }
    return $t({defaultMessage: "Non-archived channels"});
}

// A quiet button that says what is chosen.
function ListMenu<T>(props: {
    class: string;
    label: string;
    choices: PopoverChoice<T>[];
    current: T;
    on_choose: (value: T) => void;
}): JSX.Element {
    const current = (): string | undefined =>
        props.choices.find(({value}) => value === props.current)?.label;
    return (
        <ChoiceMenuButton
            class={["channel-list-menu", props.class]}
            menu_label={props.label}
            placement="bottom-end"
            choices={props.choices}
            current={props.current}
            on_choose={props.on_choose}
        >
            <span dir="auto" class="channel-list-menu-label">
                {current()}
            </span>
            <ChevronDownIcon class="channel-list-menu-icon" />
        </ChoiceMenuButton>
    );
}

function DirectoryMenus(props: {list: ChannelListState}): JSX.Element {
    const {state} = use_app();
    const filters = (): ChannelListFilters => props.list.filters;
    const folder_choices = (): PopoverChoice<FolderFilter>[] => {
        const folders: FolderFilter[] = [
            "any",
            ...(filters().offers_uncategorized() ? (["uncategorized"] as const) : []),
            ...filters()
                .folders()
                .map(({id}) => id),
        ];
        return folders.map((value) => ({value, label: folder_filter_name(state, value)}));
    };
    return (
        <div class="channel-directory-menus">
            <Show when={filters().has_archived_channels()}>
                <ListMenu
                    class="channel-directory-archived"
                    label={$t({defaultMessage: "Filter by archived status"})}
                    choices={(["non_archived", "archived", "all"] as const).map((value) => ({
                        value,
                        label: archived_label(value),
                    }))}
                    current={filters().archived()}
                    on_choose={filters().set_archived}
                />
            </Show>
            <Show when={filters().folders().length > 0}>
                <ListMenu
                    class="channel-directory-folder"
                    label={$t({defaultMessage: "Filter by folder"})}
                    choices={folder_choices()}
                    current={filters().folder()}
                    on_choose={filters().set_folder}
                />
            </Show>
            <ListMenu
                class="channel-directory-sort"
                label={$t({defaultMessage: "Sort"})}
                choices={(["name", "subscribers", "weekly_traffic"] as const).map((value) => ({
                    value,
                    label: sort_label(value),
                }))}
                current={props.list.sort()}
                on_choose={props.list.set_sort}
            />
        </div>
    );
}

function DirectoryTabs(props: {
    tab: ChannelsTab;
    counts: Record<ChannelsTab, number>;
}): JSX.Element {
    const {state} = use_app();
    // As in the web app, guests see only their own channels.
    const own_only = (): {disabled: boolean; disabled_reason: string} => ({
        disabled: is_current_user_guest(state),
        disabled_reason: $t({
            defaultMessage: "You can only view channels that you are subscribed to.",
        }),
    });
    return (
        <TabLinks<ChannelsTab>
            class="channel-directory-tabs"
            label={$t({defaultMessage: "Channel lists"})}
            value={props.tab}
            tabs={[
                {
                    key: "subscribed",
                    label: $t({defaultMessage: "Subscribed"}),
                    count: props.counts.subscribed,
                    href: channels_settings_section_url("subscribed"),
                },
                {
                    key: "available",
                    label: $t({defaultMessage: "Available"}),
                    count: props.counts.available,
                    href: channels_settings_section_url("available"),
                    ...own_only(),
                },
                {
                    key: "all",
                    label: $t({defaultMessage: "All"}),
                    count: props.counts.all,
                    href: channels_settings_section_url("all"),
                    ...own_only(),
                },
            ]}
        />
    );
}

export function ChannelDirectory(props: {
    title_id: string;
    list: ChannelListState;
    // The channel that was open before, to go on from there.
    last_channel_id: number | undefined;
    dialog: () => HTMLDialogElement | undefined;
}): JSX.Element {
    const {state} = use_app();
    const filters = (): ChannelListFilters => props.list.filters;
    const counts = createMemo(() =>
        count_channels(state, {folder: filters().folder(), archived: filters().archived()}),
    );
    const rows = createMemo((): ChannelListRow[] => {
        const channels = browse_channels(state, {
            tab: props.list.tab(),
            filter: props.list.text(),
            folder: filters().folder(),
            archived: filters().archived(),
            always_show: props.list.kept_ids(),
            sort: props.list.sort(),
        });
        // Folders would hide which channels match best, or are largest.
        return props.list.sort() === "name" &&
            props.list.text().trim() === "" &&
            filters().folder() === "any"
            ? rows_by_folder(state, channels)
            : channel_rows(channels);
    });
    const channels = createMemo(() => channels_of_rows(rows()));

    let filter_input: HTMLInputElement | undefined;
    let list_element: HTMLUListElement | undefined;
    onSettled(() => {
        if (
            props.last_channel_id !== undefined &&
            channels().some((channel) => channel.stream_id === props.last_channel_id)
        ) {
            focus_channel_row(list_element, props.last_channel_id);
        } else {
            filter_input?.focus();
        }
    });
    use_channel_list_hotkeys({
        dialog: props.dialog,
        tab: () => props.list.tab(),
        set_tab(tab) {
            window.location.hash = channels_settings_section_url(tab);
        },
        channels,
        selected() {
            const channel_id = focused_channel_id(list_element);
            return channels().find((channel) => channel.stream_id === channel_id);
        },
        select(channel) {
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

    const empty_message = (): string => {
        if (props.list.text().trim() !== "") {
            return $t({defaultMessage: "No channels match your filter."});
        }
        if (props.list.tab() === "subscribed") {
            return $t({defaultMessage: "You are not subscribed to any channels."});
        }
        if (props.list.tab() === "available") {
            return $t({defaultMessage: "No channels to show."});
        }
        return $t({defaultMessage: "There are no channels you can view in this organization."});
    };

    return (
        <div class="channel-directory">
            <header class="channels-overlay-header channel-directory-header">
                <h2 id={props.title_id} class="channels-overlay-title">
                    {$t({defaultMessage: "Channels"})}{" "}
                    <HelpLink url="/help/introduction-to-channels" />
                </h2>
                <Show
                    when={can_create_channels(state)}
                    fallback={
                        <span
                            data-tooltip={$t({
                                defaultMessage: "You do not have permission to create channels.",
                            })}
                        >
                            <Button variant="secondary" disabled>
                                {$t({defaultMessage: "Create channel"})}
                            </Button>
                        </span>
                    }
                >
                    <ButtonLink
                        variant="primary"
                        class="channels-overlay-create"
                        data-tooltip={$t({defaultMessage: "Create new channel"})}
                        data-tooltip-hotkey="N"
                        href={new_channel_hash}
                    >
                        <PlusIcon class="channels-overlay-create-icon" />
                        {$t({defaultMessage: "Create channel"})}
                    </ButtonLink>
                </Show>
            </header>
            <div class="channel-directory-tools">
                <FilterField
                    class="channel-directory-filter"
                    value={props.list.text()}
                    placeholder={$t({defaultMessage: "Search by name or description"})}
                    label={$t({defaultMessage: "Filter channels"})}
                    input_ref={(element) => {
                        filter_input = element;
                    }}
                    on_input={props.list.set_text}
                    on_enter={() => {
                        if (can_create_channels(state)) {
                            window.location.hash = new_channel_hash;
                        }
                    }}
                />
                <DirectoryTabs tab={props.list.tab()} counts={counts()} />
                <DirectoryMenus list={props.list} />
            </div>
            <Show
                when={channels().length > 0}
                fallback={
                    <div class="channels-overlay-empty">
                        <EmptyStateIcon icon={<HashtagIcon class="app-icon" />} />
                        <p class="channels-overlay-empty-message">{empty_message()}</p>
                        <Show when={props.list.tab() !== "all" && !is_current_user_guest(state)}>
                            <a
                                class="channels-overlay-empty-link"
                                href={channels_settings_section_url("all")}
                            >
                                {$t({defaultMessage: "View all channels"})}
                            </a>
                        </Show>
                        <Show when={props.list.text().trim() !== "" && can_create_channels(state)}>
                            <ButtonLink
                                variant="secondary"
                                class="channel-directory-create-searched"
                                href={new_channel_hash}
                            >
                                <PlusIcon class="channels-overlay-create-icon" />
                                <span dir="auto" class="channel-directory-searched-name">
                                    {$t(
                                        {defaultMessage: "Create “{channel_name}”"},
                                        {channel_name: props.list.text().trim()},
                                    )}
                                </span>
                            </ButtonLink>
                        </Show>
                    </div>
                }
            >
                <ChannelListRows
                    ref={(element) => {
                        list_element = element;
                    }}
                    class="channel-directory-list"
                    rows={rows()}
                    channel_count={channels().length}
                    current_id={props.last_channel_id}
                    folder_height={0.5}
                >
                    {(row) => (
                        <ChannelDirectoryRow
                            {...row}
                            names_subscribed={props.list.tab() !== "subscribed"}
                            is_subscribed={props.list.subscriptions.shows_subscribed(
                                row.channel.stream_id,
                            )}
                            is_pending={props.list.subscriptions.is_pending(row.channel.stream_id)}
                            on_toggle={() => {
                                props.list.toggle_subscription(row.channel);
                            }}
                        />
                    )}
                </ChannelListRows>
            </Show>
        </div>
    );
}
