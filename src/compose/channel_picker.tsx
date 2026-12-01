// The compose box's channel picker: a button with the channel's icon
// and colored name, which opens a popover listing the channels the
// user can write to, with a filter. As the web app's compose
// recipient dropdown (compose_recipient.ts and dropdown_widget.ts),
// it lists the subscribed channels that are not archived, by name,
// shows the filter from more than 3 channels, and matches the
// filter anywhere in a name.

import "./channel_picker.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {ChannelIcon, ChevronDownIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import {strcmp} from "../typeahead/typeahead.ts";
import {
    TypeaheadItem,
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

// The web app shows the filter only for more channels than this.
const MIN_ITEMS_TO_SHOW_SEARCH_BOX = 3;

// The popover's height, as the web app's dropdowns; it opens above
// the button when there is room, as the compose box's does.
const POPOVER_HEIGHT = 300;

export function sorted_channel_options(channels: Channel[]): Channel[] {
    return channels.toSorted((a, b) => strcmp(a.name.toLowerCase(), b.name.toLowerCase()));
}

export function filter_channel_options(channels: Channel[], query: string): Channel[] {
    const cleaned = query.trim().toLowerCase();
    return channels.filter((channel) => channel.name.toLowerCase().includes(cleaned));
}

export function ChannelPicker(props: {
    channel_id: number | undefined;
    on_select: (channel_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const popover_id = createUniqueId();
    const list_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const [query, set_query] = createSignal("");
    let button: HTMLButtonElement | undefined;
    let popover: HTMLDivElement | undefined;
    let search: HTMLInputElement | undefined;

    const channel = (): Channel | undefined =>
        props.channel_id === undefined ? undefined : state.channels[props.channel_id];
    const options = createMemo(() => sorted_channel_options(Object.values(state.channels)));
    const shown_options = createMemo(() => filter_channel_options(options(), query()));
    const navigation = create_typeahead_navigation(shown_options);
    const show_search = (): boolean => options().length > MIN_ITEMS_TO_SHOW_SEARCH_BOX;

    // The button renders before its popover can open.
    function place_popover(popover: HTMLElement): void {
        const rect = button!.getBoundingClientRect();
        popover.style.setProperty("left", `${Math.max(8, rect.left)}px`);
        if (rect.top >= POPOVER_HEIGHT || rect.top > window.innerHeight - rect.bottom) {
            popover.style.setProperty("top", "auto");
            popover.style.setProperty("bottom", `${window.innerHeight - rect.top + 4}px`);
        } else {
            popover.style.setProperty("bottom", "auto");
            popover.style.setProperty("top", `${rect.bottom + 4}px`);
        }
    }

    function close(focus_button: boolean): void {
        popover?.hidePopover();
        if (focus_button) {
            button?.focus();
        }
    }

    function choose(chosen: Channel): void {
        close(false);
        props.on_select(chosen.stream_id);
    }

    function on_list_key(event: KeyboardEvent): void {
        if (event.key === "Tab") {
            // Tab leaves the popover, as from a menu.
            close(false);
            return;
        }
        const action = navigation.handle_key(event);
        if (action === undefined) {
            return;
        }
        event.preventDefault();
        if (action === "close") {
            close(true);
        } else if (action === "select") {
            // The navigation selects only from a list with items.
            choose(shown_options()[navigation.active_index()]!);
        }
    }

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="channel-picker-button"
                style={{"--channel-picker-color": channel()?.color}}
                popovertarget={popover_id}
                aria-haspopup="listbox"
                aria-expanded={open() ? "true" : "false"}
                aria-label={
                    channel() === undefined
                        ? $t({defaultMessage: "Select a channel"})
                        : $t({defaultMessage: "Channel: {channel}"}, {channel: channel()!.name})
                }
            >
                <Show
                    when={channel()}
                    fallback={
                        <span class="channel-picker-placeholder">
                            {$t({defaultMessage: "Select a channel"})}
                        </span>
                    }
                >
                    {(current) => (
                        <>
                            <ChannelIcon channel={current()} class="channel-picker-icon" />
                            <span class="channel-picker-name">{current().name}</span>
                        </>
                    )}
                </Show>
                <ChevronDownIcon class="channel-picker-chevron" />
            </button>
            <div
                ref={(element) => {
                    popover = element;
                    element.addEventListener("beforetoggle", (event) => {
                        if (event.newState === "open") {
                            set_query("");
                            place_popover(element);
                        }
                    });
                    element.addEventListener("toggle", (event) => {
                        set_open(event.newState === "open");
                        if (event.newState === "open") {
                            (
                                search ??
                                element.querySelector<HTMLElement>(".channel-picker-options")
                            )?.focus();
                        }
                    });
                }}
                id={popover_id}
                class="channel-picker-popover"
                popover="auto"
                // The filter, or else the list, has the focus.
                onKeyDown={on_list_key}
                role="dialog"
                aria-label={$t({defaultMessage: "Choose a channel"})}
            >
                <Show when={show_search()}>
                    <input
                        ref={(element) => {
                            search = element;
                        }}
                        class="channel-picker-search"
                        type="text"
                        autocomplete="off"
                        spellcheck={false}
                        placeholder={$t({defaultMessage: "Filter channels"})}
                        aria-label={$t({defaultMessage: "Filter channels"})}
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded="true"
                        aria-controls={list_id}
                        aria-activedescendant={
                            shown_options().length > 0
                                ? typeahead_option_id(list_id, navigation.active_index())
                                : undefined
                        }
                        value={query()}
                        onInput={(event) => {
                            set_query(event.currentTarget.value);
                        }}
                    />
                </Show>
                <div
                    class="channel-picker-options"
                    // Without the filter, the list itself takes the keys.
                    tabindex={show_search() ? undefined : 0}
                    aria-activedescendant={
                        show_search() || shown_options().length === 0
                            ? undefined
                            : typeahead_option_id(list_id, navigation.active_index())
                    }
                >
                    <TypeaheadList
                        id={list_id}
                        label={$t({defaultMessage: "Channels"})}
                        items={shown_options()}
                        navigation={navigation}
                        on_select={choose}
                        placement="inline"
                        render_item={(option) => (
                            <span
                                class="channel-picker-option"
                                style={{"--typeahead-icon-color": option.color}}
                            >
                                <TypeaheadItem
                                    image={
                                        <ChannelIcon channel={option} class="typeahead-item-icon" />
                                    }
                                    primary={option.name}
                                    primary_class={
                                        option.stream_id === props.channel_id
                                            ? "channel-picker-current"
                                            : ""
                                    }
                                />
                            </span>
                        )}
                    />
                    <Show when={shown_options().length === 0}>
                        <p class="channel-picker-empty">
                            {query().trim() === ""
                                ? $t({defaultMessage: "There are no channels you can post in."})
                                : $t({defaultMessage: "No matching results"})}
                        </p>
                    </Show>
                </div>
            </div>
        </>
    );
}
