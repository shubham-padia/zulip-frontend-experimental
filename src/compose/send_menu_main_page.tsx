// The first page of the send menu: scheduling, the key that sends, and
// drafts, as zulip/zulip's send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {KeyboardKey} from "../controls/keyboard_key.tsx";
import {shown_draft_count} from "../drafts/compose_drafts_link.tsx";
import {drafts_hash} from "../drafts/drafts_data.ts";
import {$t} from "../i18n.ts";
import {CalendarClockIcon, ClockIcon, FileCheckIcon, navigation_icons} from "../icons.tsx";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {format_send_at_time} from "../scheduled_messages/scheduled_messages_data.ts";
import {$t_jsx} from "../t_jsx.tsx";

import {SendMenuItem} from "./send_menu_item.tsx";

// The menu's schedule items, for a compose box that can schedule.
export type SendMenuSchedule = {
    twenty_four_hour_time: boolean;
    // A time to offer "Schedule for {time}" at, such as that of a
    // message that is no longer scheduled.
    schedule_for?: number | undefined;
    // Whether the message may be scheduled. If not, it shows why.
    can_schedule: () => boolean;
    on_schedule: (choice: ScheduleChoice) => void;
    // Says which files the scheduled message will not have.
    without_files?: string | undefined;
    // What time the given one is for the readers of the message.
    reader_times?: (time: () => Date) => JSX.Element;
};

function modifier_key(is_mac: boolean): string {
    return is_mac ? "Cmd" : "Ctrl";
}

export function modifier_enter(is_mac: boolean): string {
    return `${modifier_key(is_mac)}+Enter`;
}

// Keys pressed together, in a sentence.
function ShortcutKeys(props: {keys: string[]}): JSX.Element {
    return (
        <span class="compose-send-menu-keys">
            <For each={props.keys}>
                {(key, index) => (
                    <>
                        {index() > 0 ? "+" : ""}
                        <KeyboardKey>{key}</KeyboardKey>
                    </>
                )}
            </For>
        </span>
    );
}

export function SendMenuMainPage(props: {
    enter_sends: boolean;
    is_mac: boolean;
    on_choose_enter_sends: (enter_sends: boolean) => void;
    schedule: SendMenuSchedule | undefined;
    // Shows the page that schedules.
    on_choose_time: () => void;
    on_schedule_for: (timestamp: number) => void;
    on_new_message: (() => void) | undefined;
    draft_count: number | undefined;
}): JSX.Element {
    const modifier_and_enter = (): string[] => [modifier_key(props.is_mac), "Enter"];
    const choices = (): {enter_sends: boolean; send: string[]; new_line: string[]}[] => [
        {enter_sends: true, send: ["Enter"], new_line: modifier_and_enter()},
        {enter_sends: false, send: modifier_and_enter(), new_line: ["Enter"]},
    ];

    return (
        <>
            <Show when={props.schedule}>
                {(schedule) => (
                    <>
                        <SendMenuItem keep_open on_choose={props.on_choose_time}>
                            <CalendarClockIcon class="popover-menu-item-icon" />
                            {$t({defaultMessage: "Schedule message"})}
                        </SendMenuItem>
                        <Show when={schedule().schedule_for}>
                            {(timestamp) => (
                                <SendMenuItem
                                    on_choose={() => {
                                        props.on_schedule_for(timestamp());
                                    }}
                                >
                                    <ClockIcon class="popover-menu-item-icon" />
                                    <span class="compose-send-menu-text">
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "Schedule for {formatted_send_later_time}",
                                            },
                                            {
                                                formatted_send_later_time: format_send_at_time(
                                                    timestamp(),
                                                    schedule().twenty_four_hour_time,
                                                ),
                                            },
                                        )}
                                        <Show when={schedule().without_files}>
                                            {(words) => (
                                                <span class="compose-send-menu-minor">
                                                    {words()}
                                                </span>
                                            )}
                                        </Show>
                                    </span>
                                </SendMenuItem>
                            )}
                        </Show>
                        <a class="popover-menu-item" role="menuitem" href="#scheduled">
                            <navigation_icons.scheduled class="popover-menu-item-icon" />
                            {$t({defaultMessage: "View scheduled messages"})}
                        </a>
                        <PopoverMenuSeparator />
                    </>
                )}
            </Show>
            <For each={choices()}>
                {(choice) => (
                    <SendMenuItem
                        class="compose-send-menu-choice"
                        checked={choice.enter_sends === props.enter_sends}
                        on_choose={() => {
                            props.on_choose_enter_sends(choice.enter_sends);
                        }}
                    >
                        <span class="compose-send-menu-radio" aria-hidden="true" />
                        <span class="compose-send-menu-text">
                            <span class="compose-send-menu-major">
                                {$t_jsx(
                                    {
                                        defaultMessage: "Press <z-shortcut></z-shortcut> to send",
                                    },
                                    {"z-shortcut": () => <ShortcutKeys keys={choice.send} />},
                                )}
                            </span>
                            <span class="compose-send-menu-minor">
                                {$t_jsx(
                                    {
                                        defaultMessage:
                                            "Press <z-shortcut></z-shortcut> to add a new line",
                                    },
                                    {"z-shortcut": () => <ShortcutKeys keys={choice.new_line} />},
                                )}
                            </span>
                        </span>
                    </SendMenuItem>
                )}
            </For>
            <Show when={props.on_new_message !== undefined}>
                <PopoverMenuSeparator />
                <SendMenuItem
                    on_choose={() => {
                        props.on_new_message?.();
                    }}
                >
                    <FileCheckIcon class="popover-menu-item-icon" />
                    {$t({defaultMessage: "Save draft and start a new message"})}
                </SendMenuItem>
            </Show>
            <Show when={props.draft_count !== undefined}>
                <PopoverMenuSeparator />
                <a class="popover-menu-item" role="menuitem" href={drafts_hash}>
                    <navigation_icons.drafts class="popover-menu-item-icon" />
                    {$t({defaultMessage: "View drafts"})}
                    <Show when={(props.draft_count ?? 0) > 0}>
                        <span class="compose-send-menu-count">
                            {shown_draft_count(props.draft_count ?? 0)}
                        </span>
                    </Show>
                </a>
            </Show>
        </>
    );
}
