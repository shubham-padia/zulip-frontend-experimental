// The hint beside the Send button for the key that sends, with a
// menu to switch the enter_sends setting, as in zulip/zulip's
// send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, flush, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";

import "./compose_send_menu.css";

export function EnterSendsMenu(props: {
    enter_sends: boolean;
    is_mac: boolean;
    on_change: (enter_sends: boolean) => void;
}): JSX.Element {
    const menu_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    let root: HTMLDivElement | undefined;
    let button: HTMLButtonElement | undefined;
    const items: HTMLElement[] = [];

    const modifier_enter = (): string => (props.is_mac ? "Cmd+Enter" : "Ctrl+Enter");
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
                {shortcut: modifier_enter()},
            ),
        },
        {
            enter_sends: false,
            send: $t({defaultMessage: "Press {shortcut} to send"}, {shortcut: modifier_enter()}),
            new_line: $t(
                {defaultMessage: "Press {shortcut} to add a new line"},
                {shortcut: "Enter"},
            ),
        },
    ];

    function focus_item(index: number): void {
        items[(index + items.length) % items.length]?.focus();
    }

    function open_menu(): void {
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
                class="compose-send-hint"
                aria-haspopup="menu"
                aria-expanded={open() ? "true" : "false"}
                aria-controls={open() ? menu_id : undefined}
                title={$t({defaultMessage: "Change the key that sends"})}
                onClick={() => {
                    if (open()) {
                        close_menu(false);
                    } else {
                        open_menu();
                    }
                }}
            >
                <span class="compose-send-hint-label">
                    {$t(
                        {defaultMessage: "{shortcut} to send"},
                        {shortcut: props.enter_sends ? "Enter" : modifier_enter()},
                    )}
                </span>
                <ChevronDownIcon class="compose-send-hint-icon" />
            </button>
            <Show when={open()}>
                <div
                    id={menu_id}
                    class="compose-send-menu-list"
                    role="menu"
                    aria-label={$t({defaultMessage: "Enter to send choices"})}
                    onKeyDown={(event) => {
                        const index = items.findIndex((item) => item === document.activeElement);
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
                    <For each={choices()}>
                        {(choice, index) => (
                            <div
                                ref={(element) => {
                                    items[index()] = element;
                                }}
                                class="compose-send-menu-item"
                                role="menuitemradio"
                                tabindex={-1}
                                aria-checked={
                                    choice.enter_sends === props.enter_sends ? "true" : "false"
                                }
                                onClick={() => {
                                    choose(choice.enter_sends);
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" || event.key === " ") {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        choose(choice.enter_sends);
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
                </div>
            </Show>
        </div>
    );
}
