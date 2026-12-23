// The compose box's channel picker: a button with the channel's icon
// and colored name, which opens a popover listing the channels the
// user can write to, with a filter. As the web app's compose
// recipient dropdown (compose_recipient.ts and dropdown_widget.ts),
// it lists the subscribed channels, the chosen one first, then as
// channel typeaheads rank them; shows the filter from more than 3
// options; and matches the filter anywhere in a name. It can also
// offer "Direct message", first unless no one may send direct
// messages, and then shows "DM" while it is chosen. The move dialog
// gives it its own channels, in their order, as the web app's move
// dropdown lists them.

import "./channel_picker.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {channel_icon_color, vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, ChevronDownIcon, UsersIcon} from "../icons.tsx";
import {aligned_left} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";
import {is_setting_group_empty} from "../state/user_groups.ts";
import {sort_streams} from "../typeahead/typeahead_helper.ts";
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

// A channel, with its color where the user is subscribed to it.
export type PickerChannel = ChannelInfo & {color?: string};

export type ChannelPickerOption = {type: "channel"; channel: PickerChannel} | {type: "dm"};

// The options for a filter: the channels whose name holds it, ranked
// as the web app's sort_streams, and "Direct message" where offered,
// which also matches "DM".
export function get_channel_picker_options(
    channels: Channel[],
    query: string,
    options: {selected_stream_id: number | undefined; dm: "first" | "last" | undefined},
): ChannelPickerOption[] {
    const cleaned = query.trim().toLowerCase();
    const matches = channels.filter((channel) => channel.name.toLowerCase().includes(cleaned));
    const result: ChannelPickerOption[] = sort_streams(
        matches,
        cleaned,
        options.selected_stream_id,
    ).map((channel) => ({type: "channel", channel}));
    const dm_names = [$t({defaultMessage: "Direct message"}), $t({defaultMessage: "DM"})];
    if (options.dm !== undefined && dm_names.some((name) => name.toLowerCase().includes(cleaned))) {
        if (options.dm === "first") {
            result.unshift({type: "dm"});
        } else {
            result.push({type: "dm"});
        }
    }
    return result;
}

export function ChannelPicker(props: {
    channel_id: number | undefined;
    on_select: (channel_id: number) => void;
    // Whether "Direct message" is chosen.
    is_dm?: boolean;
    // Offers "Direct message".
    on_select_dm?: () => void;
    // The channels to offer, in order, instead of the subscribed
    // ones.
    channels?: readonly PickerChannel[];
    disabled?: boolean;
    // The id of the field's error, if it has one.
    error_id?: string | undefined;
    shaking?: boolean;
    on_shake_end?: () => void;
    ref?: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const popover_id = createUniqueId();
    const list_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const [query, set_query] = createSignal("");
    let button: HTMLButtonElement | undefined;
    let popover: HTMLDivElement | undefined;
    let search: HTMLInputElement | undefined;

    const channel = (): PickerChannel | undefined =>
        props.is_dm === true || props.channel_id === undefined
            ? undefined
            : (get_channel_info(state, props.channel_id) ??
              props.channels?.find((option) => option.stream_id === props.channel_id));
    const dm_position = (): "first" | "last" | undefined => {
        if (props.on_select_dm === undefined) {
            return undefined;
        }
        return is_setting_group_empty(state.realm.realm_direct_message_permission_group, state)
            ? "last"
            : "first";
    };
    // Empty while the popover is closed, since a user can have very many
    // channels.
    const shown_options = createMemo((): ChannelPickerOption[] => {
        if (!open()) {
            return [];
        }
        const given = props.channels;
        if (given === undefined) {
            return get_channel_picker_options(Object.values(state.channels), query(), {
                selected_stream_id: channel()?.stream_id,
                dm: dm_position(),
            });
        }
        const cleaned = query().trim().toLowerCase();
        return given
            .filter((option) => option.name.toLowerCase().includes(cleaned))
            .map((option) => ({type: "channel", channel: option}));
    });
    const navigation = create_typeahead_navigation(shown_options);
    const show_search = (): boolean =>
        (props.channels ?? Object.values(state.channels)).length +
            (dm_position() === undefined ? 0 : 1) >
        MIN_ITEMS_TO_SHOW_SEARCH_BOX;

    // The button renders before its popover can open.
    function place_popover(popover: HTMLElement): void {
        const rect = button!.getBoundingClientRect();
        const left = aligned_left(rect, popover.offsetWidth, "start", 8);
        popover.style.setProperty("left", `${left}px`);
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

    function choose(chosen: ChannelPickerOption): void {
        close(false);
        if (chosen.type === "dm") {
            props.on_select_dm?.();
        } else {
            props.on_select(chosen.channel.stream_id);
        }
    }

    function is_current(option: ChannelPickerOption): boolean {
        return option.type === "dm"
            ? props.is_dm === true
            : props.is_dm !== true && option.channel.stream_id === props.channel_id;
    }

    function on_list_key(event: KeyboardEvent): void {
        if (event.key === "Tab") {
            // Tab leaves the popover, as from a menu.
            close(false);
            return;
        }
        const action = navigation.handle_key(event);
        if (action === undefined) {
            // With no matches, the navigation ignores Enter and Escape.
            // They still belong to the picker: Enter must not submit
            // the compose form, and Escape must not close compose.
            if (event.key === "Enter") {
                event.preventDefault();
            } else if (event.key === "Escape") {
                event.preventDefault();
                close(true);
            }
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
                    props.ref?.(element);
                }}
                type="button"
                disabled={props.disabled === true}
                class={[
                    "channel-picker-button",
                    {
                        "channel-picker-invalid": props.error_id !== undefined,
                        "compose-shake": props.shaking === true,
                    },
                ]}
                aria-invalid={props.error_id === undefined ? undefined : "true"}
                aria-describedby={props.error_id}
                onAnimationEnd={() => props.on_shake_end?.()}
                style={{
                    "--channel-picker-color": vivid_channel_color(channel()?.color),
                    "--channel-picker-icon-color": channel_icon_color(channel()?.color),
                }}
                popovertarget={popover_id}
                aria-haspopup="listbox"
                aria-expanded={open() ? "true" : "false"}
                aria-label={(() => {
                    if (props.is_dm === true) {
                        return $t({defaultMessage: "Direct message"});
                    }
                    const current = channel();
                    return current === undefined
                        ? $t({defaultMessage: "Select a channel"})
                        : $t({defaultMessage: "Channel: {channel}"}, {channel: current.name});
                })()}
            >
                <Show
                    when={channel()}
                    fallback={
                        <Show
                            when={props.is_dm === true}
                            fallback={
                                <span class="channel-picker-placeholder">
                                    {$t({defaultMessage: "Select a channel"})}
                                </span>
                            }
                        >
                            <UsersIcon class="channel-picker-icon" />
                            <span class="channel-picker-name">{$t({defaultMessage: "DM"})}</span>
                        </Show>
                    }
                >
                    {(current) => (
                        <>
                            <ChannelIcon channel={current()} class="channel-picker-icon" />
                            <span dir="auto" class="channel-picker-name">
                                {current().name}
                            </span>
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
                            set_open(true);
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
                aria-label={$t({defaultMessage: "Select a channel"})}
            >
                <Show when={show_search()}>
                    <input
                        ref={(element) => {
                            search = element;
                        }}
                        class="channel-picker-search"
                        type="text"
                        autocomplete="off"
                        spellcheck="false"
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
                                style={{
                                    "--typeahead-icon-color":
                                        option.type === "channel"
                                            ? channel_icon_color(option.channel.color)
                                            : undefined,
                                }}
                            >
                                <TypeaheadItem
                                    image={
                                        option.type === "channel" ? (
                                            <ChannelIcon
                                                channel={option.channel}
                                                class="typeahead-item-icon"
                                            />
                                        ) : (
                                            <UsersIcon class="typeahead-item-icon" />
                                        )
                                    }
                                    primary={
                                        option.type === "channel"
                                            ? option.channel.name
                                            : $t({defaultMessage: "Direct message"})
                                    }
                                    primary_class={
                                        is_current(option) ? "channel-picker-current" : ""
                                    }
                                />
                            </span>
                        )}
                    />
                    <Show when={open() && shown_options().length === 0}>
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
