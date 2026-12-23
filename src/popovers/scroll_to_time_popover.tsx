// The "Scroll to" popover of a recipient header's date, as
// zulip/zulip's scroll_to_time_popover.hbs and click_handlers.ts
// open_scroll_to_time_popover (Apache-2.0), in the Frosted look. It
// opens the feed at the narrow's oldest message, at a suggested
// date, or at a date the user picks. Zulip picks the date with
// flatpickr; this client uses the browser's date field.

import "../controls/field.css";
import "./scroll_to_time_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, flush} from "solid-js";

import {DATE_ANCHOR_FEATURE_LEVEL} from "../api/messages.ts";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ArrowUpToLineIcon, CalendarIcon, CalendarSearchIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {open_narrow_near} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState} from "../state/types.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import type {TimedMessage} from "./scroll_to_time_data.ts";
import {loaded_message_at, scroll_to_date_suggestions} from "./scroll_to_time_data.ts";

const date_field_keys = new Set(["ArrowUp", "ArrowDown", "Home", "End"]);

// The value of a date field for a day, such as "2026-12-31".
function date_input_value(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

function loaded_messages(state: AppState, narrow: Narrow): TimedMessage[] {
    return (state.narrows[narrow_key(narrow)]?.message_ids ?? []).flatMap((id) => {
        const message = state.messages[id];
        return message === undefined || message.is_local_echo ? [] : [message];
    });
}

export function ScrollToTimePopover(props: {
    narrow: Narrow;
    // The timestamp of the date that was clicked.
    timestamp: number;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const now = new Date();
    const date_input_id = createUniqueId();
    const [choosing_date, set_choosing_date] = createSignal(false);
    let date_input: HTMLInputElement | undefined;
    const messages = createMemo(() => loaded_messages(state, props.narrow));
    const suggestions = createMemo(() =>
        scroll_to_date_suggestions(messages(), props.timestamp, now),
    );
    const can_choose_date = (): boolean =>
        state.realm.zulip_feature_level >= DATE_ANCHOR_FEATURE_LEVEL;
    // As in Zulip, the calendar goes up to the end of this month.
    const max_date = date_input_value(new Date(now.getFullYear(), now.getMonth() + 1, 0));

    function open_at(message_id: number | undefined): void {
        if (message_id !== undefined) {
            open_narrow_near(state, props.narrow, message_id);
        }
    }

    // The loaded messages answer when they can, and the server
    // otherwise. A failed request leaves the feed where it is.
    async function open_at_place(
        place: {anchor: "oldest"} | {anchor: "date"; date: Date},
    ): Promise<void> {
        const narrow = state.narrows[narrow_key(props.narrow)];
        const edges = {
            found_oldest: narrow?.found_oldest === true,
            found_newest: narrow?.found_newest === true,
        };
        const loaded_id =
            place.anchor === "oldest"
                ? edges.found_oldest
                    ? messages()[0]?.id
                    : undefined
                : loaded_message_at(messages(), edges, place.date.getTime() / 1000);
        if (loaded_id !== undefined) {
            open_at(loaded_id);
            return;
        }
        try {
            open_at(
                await actions.find_message_id(
                    props.narrow,
                    place.anchor === "oldest"
                        ? place
                        : {anchor: "date", date: place.date.toISOString()},
                ),
            );
        } catch {
            // See above.
        }
    }

    function choose_date(value: string): void {
        // A date field's value is a day in the browser's time zone.
        const [year, month, day] = value.split("-").map(Number);
        if (year === undefined || month === undefined || day === undefined) {
            return;
        }
        props.on_close("item");
        void open_at_place({anchor: "date", date: new Date(year, month - 1, day)});
    }

    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Scroll to"})}
            // A menu can't hold the date's field.
            role={choosing_date() ? "dialog" : "menu"}
            class="scroll-to-time-popover"
            on_close={props.on_close}
        >
            <div class="popover-menu-header">{$t({defaultMessage: "Scroll to"})}</div>
            <PopoverMenuSeparator />
            <div
                role={choosing_date() ? "menu" : undefined}
                aria-label={choosing_date() ? $t({defaultMessage: "Scroll to"}) : undefined}
            >
                <PopoverMenuItem
                    class="scroll-to-oldest"
                    icon={<ArrowUpToLineIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Oldest message"})}
                    on_click={() => {
                        void open_at_place({anchor: "oldest"});
                    }}
                />
                <For each={suggestions()}>
                    {(suggestion) => (
                        <PopoverMenuItem
                            class="scroll-to-suggested-date"
                            icon={<CalendarIcon class="popover-menu-item-icon" />}
                            label={suggestion.label}
                            on_click={() => {
                                open_at(suggestion.message_id);
                            }}
                        />
                    )}
                </For>
            </div>
            <Show when={can_choose_date()}>
                <PopoverMenuSeparator />
                <Show
                    when={choosing_date()}
                    fallback={
                        <PopoverMenuItem
                            class="scroll-to-custom"
                            icon={<CalendarSearchIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Custom"})}
                            keep_open
                            on_click={() => {
                                set_choosing_date(true);
                                flush();
                                date_input?.focus();
                            }}
                        />
                    }
                >
                    <form
                        class="scroll-to-time-date-form"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const input = event.currentTarget.elements.namedItem("date");
                            if (input instanceof HTMLInputElement && input.value !== "") {
                                choose_date(input.value);
                            }
                        }}
                    >
                        <label class="scroll-to-time-date-label" for={date_input_id}>
                            {$t({defaultMessage: "Date"})}
                        </label>
                        <input
                            ref={(element) => {
                                date_input = element;
                            }}
                            id={date_input_id}
                            class="field-input"
                            type="date"
                            name="date"
                            required
                            max={max_date}
                            value={date_input_value(new Date(props.timestamp * 1000))}
                            onKeyDown={(event) => {
                                // The arrow keys change the date, rather
                                // than move between the menu's items.
                                if (date_field_keys.has(event.key)) {
                                    event.stopPropagation();
                                }
                            }}
                        />
                        <Button type="submit" variant="primary" size="small">
                            {$t({defaultMessage: "Go"})}
                        </Button>
                    </form>
                </Show>
            </Show>
        </Popover>
    );
}
