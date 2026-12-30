// The channels to choose one from in a dialog, open below a filter
// instead of behind a button. It is an ARIA listbox whose field keeps
// the focus: the arrow keys move a highlight, which Enter chooses.

import "./channel_choice_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {FilterField} from "../controls/filter_field.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon} from "../icons.tsx";
import {follow_size} from "../popovers/follow_size.ts";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";
import {MatchedQuery, MatchedText} from "../typeahead/matched_text.tsx";
import {LazyRows} from "../views/lazy_rows.tsx";

import type {ChannelChoiceSection} from "./channel_choice_sections.ts";
import {
    filter_channel_choice_sections,
    get_channel_choice_sections,
} from "./channel_choice_sections.ts";
import {ChannelTile} from "./channel_tile.tsx";

// What a row says: the channel, its name, and a note or its
// description.
export function ChannelChoice(props: {
    channel: ChannelInfo;
    note?: string | undefined;
}): JSX.Element {
    return (
        <>
            <ChannelTile channel={props.channel} class="channel-choice-tile" />
            <span class="channel-choice-text">
                <span dir="auto" class="channel-choice-name">
                    <MatchedText text={props.channel.name} />
                </span>
                <Show
                    when={props.note}
                    fallback={
                        <Show when={props.channel.rendered_description !== ""}>
                            {/* Its links are not for here, where a click
                                chooses the channel. */}
                            <span inert class="channel-choice-description">
                                <RenderedText
                                    class="channel-choice-description-text"
                                    html={props.channel.rendered_description}
                                />
                            </span>
                        </Show>
                    }
                >
                    {(note) => <span class="channel-choice-description">{note()}</span>}
                </Show>
            </span>
        </>
    );
}

// Of the last rows in view, as in the stylesheet.
const FADE_HEIGHT = 20;

export function ChannelChoiceList(props: {
    label: string;
    channels: readonly ChannelInfo[];
    // The channel that is chosen, once one is.
    selected_id: number | undefined;
    // Where the user starts from, which is no new choice.
    present_id: number;
    on_select: (channel_id: number) => void;
    filter_ref: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [is_filter_focused, set_is_filter_focused] = createSignal(false);
    let list: HTMLDivElement | undefined;

    const all_sections = createMemo(() => get_channel_choice_sections(state, props.channels));
    const matching_sections = createMemo(() =>
        filter_channel_choice_sections(all_sections(), query()),
    );
    // The chosen channel stays in view, above the matches, when it is
    // not one of them, so that nobody takes the match for it.
    const chosen_apart = createMemo((): ChannelInfo | undefined => {
        const {selected_id} = props;
        return matching_sections().some((section) =>
            section.channels.some((channel) => channel.stream_id === selected_id),
        )
            ? undefined
            : props.channels.find((channel) => channel.stream_id === selected_id);
    });
    const sections = createMemo((): ChannelChoiceSection[] => {
        const chosen = chosen_apart();
        return chosen === undefined
            ? matching_sections()
            : [{id: "chosen", title: props.label, channels: [chosen]}, ...matching_sections()];
    });
    const shown_channels = createMemo(() => sections().flatMap((section) => section.channels));
    const positions = createMemo(
        () => new Map(shown_channels().map((channel, index) => [channel.stream_id, index])),
    );
    // The channel that the arrow keys went to since the filter last
    // changed.
    const [moved_to_id, set_moved_to_id] = createSignal<number | undefined>(() => {
        query();
        return undefined;
    });
    const start_id = (): number => props.selected_id ?? props.present_id;
    // The highlight starts at the chosen channel, or at the first match.
    const active_id = (): number | undefined => {
        const moved_to = moved_to_id();
        if (moved_to !== undefined && positions().has(moved_to)) {
            return moved_to;
        }
        return query().trim() === "" && positions().has(start_id())
            ? start_id()
            : matching_sections()[0]?.channels[0]?.stream_id;
    };
    const option_id = (channel_id: number): string => `${list_id}-${channel_id}`;

    // Where a row is in what scrolls. Not from getBoundingClientRect, as
    // the dialog may still grow while it opens.
    function row_place(channel_id: number): {row: HTMLElement; top: number} | undefined {
        const row = document.querySelector<HTMLElement>(`#${CSS.escape(option_id(channel_id))}`);
        return list === undefined || row === null
            ? undefined
            : {row, top: row.offsetTop - list.offsetTop};
    }

    // scrollIntoView would scroll the dialog too.
    function scroll_into_view(channel_id: number): void {
        const place = row_place(channel_id);
        if (list === undefined || place === undefined) {
            return;
        }
        const {row, top} = place;
        const lowest_bottom = list.scrollTop + list.offsetHeight - FADE_HEIGHT;
        if (positions().get(channel_id) === 0) {
            // With the title above it.
            list.scrollTop = 0;
        } else if (top < list.scrollTop) {
            list.scrollTop = top;
        } else if (top + row.offsetHeight > lowest_bottom) {
            list.scrollTop += top + row.offsetHeight - lowest_bottom;
        }
    }

    // In the middle, or near it, so that the list starts with a whole row
    // or a section's title.
    function scroll_to_middle(channel_id: number): void {
        const place = row_place(channel_id);
        const section = place?.row.closest<HTMLElement>("[role=group]");
        if (list === undefined || place === undefined || !section) {
            return;
        }
        const {offsetHeight: height} = place.row;
        const rows_above = Math.floor((list.offsetHeight - height) / 2 / height);
        const top = place.top - rows_above * height;
        const section_top = section.offsetTop - list.offsetTop;
        list.scrollTop = Math.max(top, section_top);
        scroll_into_view(channel_id);
    }

    // The dialog around the list has no size before it opens, which it
    // does right after its content is there.
    onSettled(() => {
        queueMicrotask(() => {
            scroll_to_middle(start_id());
        });
        // Notes in the dialog about the chosen channel leave the list less
        // room.
        return list === undefined
            ? undefined
            : follow_size(list, () => {
                  if (props.selected_id !== undefined && query() === "") {
                      scroll_to_middle(props.selected_id);
                  }
              });
    });

    function filter_by(value: string): void {
        set_query(value);
        // Once the rows are there.
        queueMicrotask(() => {
            if (value === "") {
                scroll_to_middle(start_id());
            } else if (list !== undefined) {
                list.scrollTop = 0;
            }
        });
    }

    function choose(channel_id: number): void {
        props.on_select(channel_id);
        set_moved_to_id(undefined);
        if (query() !== "") {
            filter_by("");
        }
    }

    function on_key_down(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        const channels = shown_channels();
        const active = active_id();
        switch (event.key) {
            case "ArrowDown":
            case "ArrowUp": {
                event.preventDefault();
                if (active === undefined) {
                    return;
                }
                const step = event.key === "ArrowDown" ? 1 : -1;
                const index = positions().get(active)! + step + channels.length;
                const next = channels[index % channels.length]!.stream_id;
                set_moved_to_id(next);
                queueMicrotask(() => {
                    scroll_into_view(next);
                });
                return;
            }
            case "Enter":
                // Not for the form around the list.
                event.preventDefault();
                if (active !== undefined) {
                    choose(active);
                }
                return;
            case "Escape":
                // The first one is for the filter, the next for the dialog.
                if (query() !== "") {
                    event.preventDefault();
                    filter_by("");
                }
        }
    }

    return (
        <>
            <FilterField
                class="channel-choice-filter"
                value={query()}
                placeholder={$t({defaultMessage: "Filter channels"})}
                label={$t({defaultMessage: "Filter channels"})}
                input_ref={props.filter_ref}
                on_input={filter_by}
                listbox={{
                    id: list_id,
                    active_option_id: (() => {
                        const active = active_id();
                        return active === undefined ? undefined : option_id(active);
                    })(),
                    on_key_down,
                    on_focus_change: set_is_filter_focused,
                }}
            />
            <div
                ref={(element) => {
                    list = element;
                }}
                id={list_id}
                class="channel-choice-list"
                role="listbox"
                // A browser would make it a stop for Tab, as it scrolls.
                tabindex="-1"
                aria-label={props.label}
                data-lazy-scroller=""
            >
                <MatchedQuery value={query}>
                    <For each={sections()} keyed={(section) => section.id}>
                        {(section) => (
                            <div role="group" aria-labelledby={`${list_id}-${section().id}-title`}>
                                <div
                                    id={`${list_id}-${section().id}-title`}
                                    class="channel-choice-section-title"
                                >
                                    <span dir="auto">{section().title}</span>
                                </div>
                                <LazyRows
                                    each={section().channels}
                                    row_key={(channel) => channel.stream_id}
                                    always_draw={(channel) =>
                                        channel.stream_id === active_id() ||
                                        channel.stream_id === start_id()
                                    }
                                >
                                    {(channel) => (
                                        <div
                                            id={option_id(channel().stream_id)}
                                            class={[
                                                "channel-choice",
                                                {
                                                    "channel-choice-selected":
                                                        channel().stream_id === props.selected_id,
                                                    "channel-choice-present":
                                                        channel().stream_id === props.present_id,
                                                    "channel-choice-active":
                                                        is_filter_focused() &&
                                                        channel().stream_id === active_id(),
                                                },
                                            ]}
                                            role="option"
                                            aria-selected={
                                                channel().stream_id === props.selected_id
                                                    ? "true"
                                                    : "false"
                                            }
                                            aria-posinset={
                                                (positions().get(channel().stream_id) ?? 0) + 1
                                            }
                                            aria-setsize={shown_channels().length}
                                            // The focus stays where it is.
                                            onMouseDown={(event) => {
                                                event.preventDefault();
                                            }}
                                            onClick={() => {
                                                choose(channel().stream_id);
                                            }}
                                        >
                                            <ChannelChoice
                                                channel={channel()}
                                                note={
                                                    channel().stream_id === props.present_id
                                                        ? $t({defaultMessage: "It is here now"})
                                                        : undefined
                                                }
                                            />
                                            <CheckIcon class="channel-choice-check" />
                                        </div>
                                    )}
                                </LazyRows>
                            </div>
                        )}
                    </For>
                </MatchedQuery>
                <Show when={matching_sections().length === 0}>
                    <p class="channel-choice-empty">
                        {$t({defaultMessage: "No matching results"})}
                    </p>
                </Show>
            </div>
        </>
    );
}
