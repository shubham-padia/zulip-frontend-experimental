// The first page of the send menu: the key that sends, scheduling, and
// drafts, as zulip/zulip's send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {shown_draft_count} from "../drafts/compose_drafts_link.tsx";
import {drafts_hash} from "../drafts/drafts_data.ts";
import {$t} from "../i18n.ts";
import {
    CalendarClockIcon,
    CalendarDaysIcon,
    CalendarIcon,
    DraftsIcon,
    FileCheckIcon,
} from "../icons.tsx";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {format_send_at_time} from "../scheduled_messages/scheduled_messages_data.ts";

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
};

export function modifier_enter(is_mac: boolean): string {
    return is_mac ? "Cmd+Enter" : "Ctrl+Enter";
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
    on_follow_link: () => void;
}): JSX.Element {
    const choices = (): {
        enter_sends: boolean;
        send: string;
        new_line: string;
    }[] => [
        {
            enter_sends: true,
            send: $t({defaultMessage: "Press {shortcut} to send"}, {shortcut: "Enter"}),
            new_line: $t(
                {defaultMessage: "Press {shortcut} to add a new line"},
                {shortcut: modifier_enter(props.is_mac)},
            ),
        },
        {
            enter_sends: false,
            send: $t(
                {defaultMessage: "Press {shortcut} to send"},
                {shortcut: modifier_enter(props.is_mac)},
            ),
            new_line: $t(
                {defaultMessage: "Press {shortcut} to add a new line"},
                {shortcut: "Enter"},
            ),
        },
    ];

    return (
        <>
            <For each={choices()}>
                {(choice) => (
                    <div
                        class="popover-menu-item compose-send-menu-choice"
                        role="menuitemradio"
                        tabindex={-1}
                        aria-checked={choice.enter_sends === props.enter_sends ? "true" : "false"}
                        onClick={() => {
                            props.on_choose_enter_sends(choice.enter_sends);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                event.stopPropagation();
                                props.on_choose_enter_sends(choice.enter_sends);
                            }
                        }}
                    >
                        <span class="compose-send-menu-radio" aria-hidden="true" />
                        <span class="compose-send-menu-text">
                            <span class="compose-send-menu-major">{choice.send}</span>
                            <span class="compose-send-menu-minor">{choice.new_line}</span>
                        </span>
                    </div>
                )}
            </For>
            <Show when={props.schedule}>
                {(schedule) => (
                    <>
                        <PopoverMenuSeparator />
                        <SendMenuItem on_choose={props.on_choose_time}>
                            <CalendarIcon class="popover-menu-item-icon" />
                            {$t({defaultMessage: "Schedule message"})}
                        </SendMenuItem>
                        <Show when={schedule().schedule_for}>
                            {(timestamp) => (
                                <SendMenuItem
                                    on_choose={() => {
                                        props.on_schedule_for(timestamp());
                                    }}
                                >
                                    <CalendarClockIcon class="popover-menu-item-icon" />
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
                                </SendMenuItem>
                            )}
                        </Show>
                        <a
                            class="popover-menu-item"
                            role="menuitem"
                            tabindex={-1}
                            href="#scheduled"
                            onClick={() => {
                                props.on_follow_link();
                            }}
                        >
                            <CalendarDaysIcon class="popover-menu-item-icon" />
                            {$t({defaultMessage: "View scheduled messages"})}
                        </a>
                    </>
                )}
            </Show>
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
                <a
                    class="popover-menu-item"
                    role="menuitem"
                    tabindex={-1}
                    href={drafts_hash}
                    onClick={() => {
                        props.on_follow_link();
                    }}
                >
                    <DraftsIcon class="popover-menu-item-icon" />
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
