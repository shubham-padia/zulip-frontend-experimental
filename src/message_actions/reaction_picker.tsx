// The emoji picker for adding a reaction to a message, as zulip/zulip's
// web/src/emoji_picker.ts (Apache-2.0).

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {createMemo, onCleanup, onSettled} from "solid-js";

import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import type {EmojiData, EmojiDict} from "../emoji/emoji_data.ts";
import {EmojiPicker} from "../emoji/emoji_picker.tsx";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {aligned_left} from "../layout/page_direction.ts";
import {end_popover, place_popover} from "../popovers/popover_sheet.ts";
import {watch_sheet_closing} from "../popovers/sheet_gestures.ts";
import {use_app} from "../state/app_context.ts";

import type {MessageActions} from "./message_actions.ts";

const GAP = 4;
const EDGE = 8;

// Below the anchor, aligned to its end edge, or above it where
// there is more room there.
function place(element: HTMLElement, anchor: HTMLElement): void {
    if (!anchor.isConnected) {
        return;
    }
    const rect = anchor.getBoundingClientRect();
    const height = element.offsetHeight;
    const left = aligned_left(rect, element.offsetWidth, "end", EDGE);
    element.style.setProperty("left", `${left}px`);
    const below = window.innerHeight - rect.bottom;
    if (below >= height + GAP + EDGE || below >= rect.top) {
        // With too little room on both sides, it covers the anchor
        // rather than leave the window.
        const lowest = window.innerHeight - height - EDGE;
        element.style.setProperty(
            "top",
            `${Math.max(EDGE, Math.min(rect.bottom + GAP, lowest))}px`,
        );
    } else {
        element.style.setProperty("top", `${Math.max(EDGE, rect.top - GAP - height)}px`);
    }
}

// Whether part of the anchor is in the feed's visible area.
function is_in_view(anchor: HTMLElement): boolean {
    if (!anchor.isConnected) {
        return false;
    }
    const rect = anchor.getBoundingClientRect();
    const area = anchor.closest(".message-feed-list")?.getBoundingClientRect();
    return rect.bottom >= (area?.top ?? 0) && rect.top <= (area?.bottom ?? window.innerHeight);
}

// Closes the popover on a press outside it and its anchor. A press on
// the anchor is left to the anchor, which toggles the popover. As in
// the web app, a scroll moves the popover with its anchor, and closes
// it once the anchor is out of view: the feed also scrolls by itself,
// such as when a message comes.
function follow_anchor(options: {
    get_popover: () => HTMLElement | undefined;
    get_anchor: () => HTMLElement;
    place: (element: HTMLElement) => void;
    close: () => void;
}): void {
    const {get_popover, get_anchor, close} = options;
    const outside = (target: EventTarget | null): boolean =>
        target instanceof Node &&
        get_popover()?.contains(target) !== true &&
        !get_anchor().contains(target);
    const on_pointerdown = (event: PointerEvent): void => {
        if (outside(event.target)) {
            close();
        }
    };
    const on_scroll = (event: Event): void => {
        const popover = get_popover();
        if (popover === undefined || !outside(event.target)) {
            return;
        }
        if (is_in_view(get_anchor())) {
            place_popover(popover, () => {
                options.place(popover);
            });
        } else {
            close();
        }
    };
    window.addEventListener("pointerdown", on_pointerdown, {capture: true});
    window.addEventListener("scroll", on_scroll, {capture: true});
    onCleanup(() => {
        window.removeEventListener("pointerdown", on_pointerdown, true);
        window.removeEventListener("scroll", on_scroll, true);
    });
}

// The emoji the picker names, by its name or an alias.
export function find_emoji(data: EmojiData | undefined, name: string): EmojiDict | undefined {
    if (data === undefined) {
        return undefined;
    }
    const emoji = data.emojis_by_name.get(name);
    if (emoji !== undefined) {
        return emoji;
    }
    return [...data.emojis_by_name.values()].find((candidate) => candidate.aliases.includes(name));
}

// Whether the user already reacted to the message with an emoji, as the
// web app's reaction picker marks them. Follows the message.
export function create_has_reacted(message_id: () => number): (emoji: EmojiDict) => boolean {
    const {state} = use_app();
    const reacted_keys = createMemo(
        () =>
            new Set(
                (state.messages[message_id()]?.reactions ?? [])
                    .filter((reaction) => reaction.user_id === state.current_user_id)
                    .map((reaction) => `${reaction.reaction_type},${reaction.emoji_code}`),
            ),
    );
    return (emoji) => {
        const {reaction_type, emoji_code} = emoji_reaction_details(emoji);
        return reacted_keys().has(`${reaction_type},${emoji_code}`);
    };
}

export function ReactionPicker(props: {
    message_id: number;
    anchor: HTMLElement;
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    const emoji_data = use_emoji_data(state);
    const has_reacted = create_has_reacted(() => props.message_id);
    let popover: HTMLDivElement | undefined;
    const close = (focus_anchor: boolean): void => {
        props.message_actions.close_reaction_picker();
        if (focus_anchor) {
            props.message_actions.return_focus(props.anchor);
        }
    };
    let pressing = false;
    const on_pointerdown = (): void => {
        pressing = true;
        setTimeout(() => {
            pressing = false;
        }, 0);
    };
    onSettled(() => {
        window.addEventListener("pointerdown", on_pointerdown, {capture: true});
        return () => {
            window.removeEventListener("pointerdown", on_pointerdown, true);
        };
    });
    follow_anchor({
        get_popover: () => popover,
        get_anchor: () => props.anchor,
        place(element) {
            place(element, props.anchor);
        },
        close() {
            close(false);
        },
    });
    onSettled(() => {
        if (popover === undefined) {
            return undefined;
        }
        return watch_sheet_closing(popover, () => {
            close(false);
        });
    });
    onCleanup(() => {
        if (popover !== undefined) {
            end_popover(popover);
        }
    });
    return (
        <Portal>
            <div
                ref={(element) => {
                    popover = element;
                    queueMicrotask(() => {
                        place_popover(element, () => {
                            place(element, props.anchor);
                        });
                    });
                }}
                class="message-reaction-picker"
            >
                <EmojiPicker
                    on_select={(emoji_name, keep_open) => {
                        const emoji = find_emoji(emoji_data(), emoji_name);
                        if (!keep_open) {
                            close(true);
                        }
                        if (emoji !== undefined) {
                            props.message_actions.toggle_reaction(
                                props.message_id,
                                emoji_reaction_details(emoji),
                            );
                        }
                    }}
                    is_selected={has_reacted}
                    // Escape returns to the control; a press leaves
                    // the focus where it goes.
                    on_close={() => {
                        close(!pressing);
                    }}
                />
            </div>
        </Portal>
    );
}
