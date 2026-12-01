// The emoji picker of the compose box's emoji button, as the web
// app's: it opens by the button, inserts the picked emoji's :name:
// syntax into the message, and closes. A second press of the button
// closes it too. The caller renders view() anywhere; the picker goes
// to the end of the page, out of any frosted container, and is
// placed by the button.

import "./compose_emoji_picker.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, onCleanup} from "solid-js";

import {EmojiPicker} from "../emoji/emoji_picker.tsx";
import {end_popover, place_popover} from "../popovers/popover_sheet.ts";

import type {EmojiButtonContext} from "./compose_box.tsx";

// The space the picker needs above the button to open there, as the
// channel picker's popover.
const MIN_SPACE_ABOVE = 360;
const GAP = 6;
const EDGE = 8;

export type ComposeEmojiPicker = {
    open: (context: EmojiButtonContext) => void;
    view: () => JSX.Element;
};

export function create_compose_emoji_picker(): ComposeEmojiPicker {
    const [context, set_context] = createSignal<EmojiButtonContext | undefined>(undefined);
    // Set when a press on the button closed the picker, so that the
    // press's click does not open it again.
    let closed_by_button = false;
    // What the current press is on, while it is dispatched.
    let press: "button" | "elsewhere" | undefined;

    const on_pointerdown = (event: PointerEvent): void => {
        const anchor = context()?.anchor;
        press =
            anchor !== undefined && event.target instanceof Node && anchor.contains(event.target)
                ? "button"
                : "elsewhere";
        closed_by_button = false;
        setTimeout(() => {
            press = undefined;
        }, 0);
    };
    // The window hears a press before the picker, which listens on
    // the document.
    window.addEventListener("pointerdown", on_pointerdown, {capture: true});
    onCleanup(() => {
        window.removeEventListener("pointerdown", on_pointerdown, true);
    });

    function close(focus_button: boolean): void {
        const anchor = context()?.anchor;
        closed_by_button = press === "button";
        set_context(undefined);
        if (focus_button) {
            anchor?.focus();
        }
    }

    function place(element: HTMLElement, anchor: HTMLElement): void {
        const rect = anchor.getBoundingClientRect();
        const width = element.offsetWidth;
        const left = Math.min(rect.left, window.innerWidth - width - EDGE);
        element.style.setProperty("left", `${Math.max(EDGE, left)}px`);
        if (rect.top >= MIN_SPACE_ABOVE || rect.top > window.innerHeight - rect.bottom) {
            element.style.setProperty("bottom", `${window.innerHeight - rect.top + GAP}px`);
        } else {
            element.style.setProperty("top", `${rect.bottom + GAP}px`);
        }
    }

    return {
        open(next) {
            if (closed_by_button) {
                closed_by_button = false;
                return;
            }
            if (context() !== undefined) {
                close(false);
                return;
            }
            set_context(next);
        },
        view: () => (
            <Show when={context()}>
                {(current) => {
                    let picker: HTMLDivElement | undefined;
                    onCleanup(() => {
                        if (picker !== undefined) {
                            end_popover(picker);
                        }
                    });
                    return (
                        <Portal>
                            <div
                                ref={(element) => {
                                    picker = element;
                                    queueMicrotask(() => {
                                        place_popover(element, () => {
                                            place(element, current().anchor);
                                        });
                                    });
                                }}
                                class="compose-emoji-picker"
                            >
                                <EmojiPicker
                                    on_select={(emoji_name) => {
                                        const {insert_emoji} = current();
                                        close(false);
                                        insert_emoji(emoji_name);
                                    }}
                                    // Escape returns to the button; a press
                                    // leaves the focus where it goes.
                                    on_close={() => {
                                        close(press === undefined);
                                    }}
                                />
                            </div>
                        </Portal>
                    );
                }}
            </Show>
        ),
    };
}
