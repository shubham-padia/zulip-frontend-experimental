// The hint beside the Send button for the key that sends, and the arrow
// joined to that button, with a menu to switch the enter_sends setting and to schedule the
// message, as in zulip/zulip's send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createSignal, flush} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";
import type {PopoverAnchor} from "../popovers/popover.tsx";
import {Popover, focus_first_item} from "../popovers/popover.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {CustomTimeForm, ScheduleOptions} from "../scheduled_messages/schedule_options.tsx";
import {get_filtered_send_opts} from "../scheduled_messages/scheduled_messages_data.ts";

import type {SendMenuSchedule} from "./send_menu_main_page.tsx";
import {SendMenuMainPage, modifier_enter} from "./send_menu_main_page.tsx";
import "./compose_send_menu.css";

const TIMES_UPDATE_INTERVAL_MS = 60 * 1000;

type MenuPage = "main" | "schedule" | "custom_time";

export function EnterSendsMenu(props: {
    enter_sends: boolean;
    is_mac: boolean;
    on_change: (enter_sends: boolean) => void;
    schedule?: SendMenuSchedule;
    // Keeps the message as a draft and empties the box, while it has
    // a message to keep.
    on_new_message?: (() => void) | undefined;
    // The number of drafts to the box's recipient, where the box itself
    // has no room for the link to them.
    draft_count?: number | undefined;
}): JSX.Element {
    const [anchor, set_anchor] = createSignal<PopoverAnchor | undefined>(undefined);
    const [page, set_page] = createSignal<MenuPage>("main");
    // For the times that the menu offers.
    const [now, set_now] = createSignal(new Date());
    const send_later_times = createMemo(
        () => get_filtered_send_opts(now(), props.schedule?.twenty_four_hour_time === true),
        // Their buttons, one of which may have the focus, stay until
        // the times change.
        {equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)},
    );
    let button: HTMLButtonElement | undefined;
    let page_element: HTMLDivElement | undefined;
    let custom_time_input: HTMLInputElement | undefined;

    function open_menu(): void {
        set_now(new Date());
        set_page("main");
        set_anchor(button);
    }

    function close_menu(): void {
        set_anchor(undefined);
    }

    function choose(enter_sends: boolean): void {
        if (enter_sends !== props.enter_sends) {
            props.on_change(enter_sends);
        }
    }

    function show_page(new_page: MenuPage): void {
        set_now(new Date());
        set_page(new_page);
        flush();
        if (new_page === "custom_time") {
            custom_time_input?.focus();
        } else {
            focus_first_item(() => page_element);
        }
    }

    // While the menu is open, a time may become too near to schedule
    // for, and midnight changes which days it offers.
    createEffect(anchor, (current) => {
        if (current === undefined) {
            return undefined;
        }
        const timer = setInterval(() => {
            set_now(new Date());
        }, TIMES_UPDATE_INTERVAL_MS);
        return () => {
            clearInterval(timer);
        };
    });

    function schedule(choice: ScheduleChoice): void {
        close_menu();
        props.schedule?.on_schedule(choice);
    }

    // As the web app's open_schedule_message_menu, what is wrong with the
    // message shows before the user chooses a time.
    function choose_time(): void {
        if (props.schedule?.can_schedule() === true) {
            show_page("schedule");
        } else {
            close_menu();
        }
    }

    function schedule_for(timestamp: number): void {
        schedule({timestamp, below_minimum: false});
    }

    const schedule_choice = (choice: ScheduleChoice): void => {
        schedule(choice);
    };

    function start_new_message(): void {
        close_menu();
        props.on_new_message?.();
    }

    return (
        <>
            <span class="compose-send-hint">
                {$t(
                    {defaultMessage: "Press {shortcut} to send"},
                    {shortcut: props.enter_sends ? "Enter" : modifier_enter(props.is_mac)},
                )}
            </span>
            <div class="compose-send-menu">
                <button
                    ref={(element) => {
                        button = element;
                    }}
                    type="button"
                    class="compose-send-options"
                    aria-label={$t({defaultMessage: "Send options"})}
                    aria-haspopup="menu"
                    aria-expanded={anchor() === undefined ? "false" : "true"}
                    data-tooltip={$t({defaultMessage: "Send options"})}
                    onClick={() => {
                        if (anchor() === undefined) {
                            open_menu();
                        } else {
                            close_menu();
                        }
                    }}
                >
                    <ChevronDownIcon class="compose-send-options-icon" />
                </button>
                {/* Keyed, since what an item does may take the menu away before
                    it closes itself. */}
                <Show when={anchor()} keyed>
                    {(current) => (
                        // Out of the message box, whose keys send.
                        <Portal>
                            <Popover
                                anchor={current}
                                placement="bottom-end"
                                label={
                                    page() === "main"
                                        ? $t({defaultMessage: "Send options"})
                                        : $t({defaultMessage: "Schedule message"})
                                }
                                role="menu"
                                class="compose-send-menu-list"
                                focus_checked
                                on_close={close_menu}
                            >
                                <div
                                    ref={(element) => {
                                        page_element = element;
                                    }}
                                    class="compose-send-menu-page"
                                >
                                    <Switch>
                                        <Match when={page() === "main"}>
                                            <SendMenuMainPage
                                                enter_sends={props.enter_sends}
                                                is_mac={props.is_mac}
                                                on_choose_enter_sends={choose}
                                                schedule={props.schedule}
                                                on_choose_time={choose_time}
                                                on_schedule_for={schedule_for}
                                                on_new_message={
                                                    props.on_new_message === undefined
                                                        ? undefined
                                                        : start_new_message
                                                }
                                                draft_count={props.draft_count}
                                            />
                                        </Match>
                                        <Match when={page() === "schedule"}>
                                            <ScheduleOptions
                                                options={send_later_times()}
                                                on_choose={schedule_choice}
                                                on_custom_time={() => {
                                                    show_page("custom_time");
                                                }}
                                            />
                                        </Match>
                                        <Match when={page() === "custom_time"}>
                                            <CustomTimeForm
                                                now={now()}
                                                on_choose={schedule_choice}
                                                reader_times={props.schedule?.reader_times}
                                                input_ref={(element) => {
                                                    custom_time_input = element;
                                                }}
                                            />
                                        </Match>
                                    </Switch>
                                </div>
                            </Popover>
                        </Portal>
                    )}
                </Show>
            </div>
        </>
    );
}
