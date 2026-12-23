// The hint beside the Send button for the key that sends, and the arrow
// joined to that button, with a menu to switch the enter_sends setting and to schedule the
// message, as in zulip/zulip's send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {CustomTimeForm, ScheduleOptions} from "../scheduled_messages/schedule_options.tsx";
import {send_later_options} from "../scheduled_messages/scheduled_messages_data.ts";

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
    const menu_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const [page, set_page] = createSignal<MenuPage>("main");
    // For the times that the menu offers.
    const [now, set_now] = createSignal(new Date());
    const send_later_times = createMemo(
        () => send_later_options(now(), props.schedule?.twenty_four_hour_time === true),
        // Their buttons, one of which may have the focus, stay until
        // the times change.
        {equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)},
    );
    let root: HTMLDivElement | undefined;
    let button: HTMLButtonElement | undefined;
    let menu: HTMLDivElement | undefined;
    let custom_time_input: HTMLInputElement | undefined;
    const items = (): HTMLElement[] =>
        menu === undefined
            ? []
            : [...menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')];

    function focus_item(index: number): void {
        const all = items();
        all[(index + all.length) % all.length]?.focus();
    }

    function open_menu(): void {
        set_now(new Date());
        set_page("main");
        set_open(true);
        flush();
        focus_item(props.enter_sends ? 0 : 1);
    }

    function close_menu(refocus: boolean): void {
        set_open(false);
        if (refocus) {
            button?.focus();
        }
    }

    function choose(enter_sends: boolean): void {
        set_open(false);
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
            focus_item(0);
        }
    }

    // While the menu is open, a time may become too near to schedule
    // for, and midnight changes which days it offers.
    createEffect(open, (is_open) => {
        if (!is_open) {
            return undefined;
        }
        const timer = setInterval(() => {
            const had_focus = menu?.contains(document.activeElement) === true;
            set_now(new Date());
            flush();
            if (had_focus && menu?.contains(document.activeElement) !== true) {
                focus_item(0);
            }
        }, TIMES_UPDATE_INTERVAL_MS);
        return () => {
            clearInterval(timer);
        };
    });

    function schedule(choice: ScheduleChoice): void {
        set_open(false);
        props.schedule?.on_schedule(choice);
    }

    // As the web app's open_schedule_message_menu, what is wrong with the
    // message shows before the user chooses a time.
    function choose_time(): void {
        if (props.schedule?.can_schedule() === true) {
            show_page("schedule");
        } else {
            set_open(false);
        }
    }

    function schedule_for(timestamp: number): void {
        schedule({timestamp, below_minimum: false});
    }

    const schedule_choice = (choice: ScheduleChoice): void => {
        schedule(choice);
    };

    function start_new_message(): void {
        set_open(false);
        props.on_new_message?.();
    }

    onSettled(() => {
        const on_pointerdown = (event: PointerEvent): void => {
            if (open() && event.target instanceof Node && root?.contains(event.target) !== true) {
                close_menu(false);
            }
        };
        document.addEventListener("pointerdown", on_pointerdown);
        return () => {
            document.removeEventListener("pointerdown", on_pointerdown);
        };
    });

    return (
        <>
            <span class="compose-send-hint">
                {$t(
                    {defaultMessage: "Press {shortcut} to send"},
                    {shortcut: props.enter_sends ? "Enter" : modifier_enter(props.is_mac)},
                )}
            </span>
            <div
                ref={(element) => {
                    root = element;
                }}
                class="compose-send-menu"
            >
                <button
                    ref={(element) => {
                        button = element;
                    }}
                    type="button"
                    class="compose-send-options"
                    aria-label={$t({defaultMessage: "Send options"})}
                    aria-haspopup="menu"
                    aria-expanded={open() ? "true" : "false"}
                    aria-controls={open() ? menu_id : undefined}
                    data-tooltip={$t({defaultMessage: "Send options"})}
                    onClick={() => {
                        if (open()) {
                            close_menu(false);
                        } else {
                            open_menu();
                        }
                    }}
                >
                    <ChevronDownIcon class="compose-send-options-icon" />
                </button>
                <Show when={open()}>
                    <div
                        ref={(element) => {
                            menu = element;
                        }}
                        id={menu_id}
                        class="compose-send-menu-list"
                        role="menu"
                        aria-label={
                            page() === "main"
                                ? $t({defaultMessage: "Send options"})
                                : $t({defaultMessage: "Schedule message"})
                        }
                        onKeyDown={(event) => {
                            const index = items().findIndex(
                                (item) => item === document.activeElement,
                            );
                            // The custom time's fields take their own keys.
                            if (page() === "custom_time" && event.key !== "Escape") {
                                return;
                            }
                            switch (event.key) {
                                case "ArrowDown":
                                    focus_item(index + 1);
                                    break;
                                case "ArrowUp":
                                    focus_item(index - 1);
                                    break;
                                case "Escape":
                                    // Only the menu closes, not the compose box.
                                    event.stopPropagation();
                                    close_menu(true);
                                    break;
                                case "Tab":
                                    close_menu(false);
                                    return;
                                default:
                                    return;
                            }
                            event.preventDefault();
                        }}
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
                                    on_follow_link={() => {
                                        set_open(false);
                                    }}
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
                                    input_ref={(element) => {
                                        custom_time_input = element;
                                    }}
                                />
                            </Match>
                        </Switch>
                    </div>
                </Show>
            </div>
        </>
    );
}
