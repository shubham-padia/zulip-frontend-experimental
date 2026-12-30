// Which card is open beside the narrow sidebar. Pointing at a sign
// opens its card for as long as the pointer is there; a press on the
// sign, or anything done in the card, holds it open until the user goes
// elsewhere. Pointing at the other sign shows its card, unless a menu is
// open from this one.

import {createSignal, flush, onCleanup, onSettled} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {open_popover_anchor} from "../popovers/popover_state.ts";
import {on_leave_view_while} from "../routing/on_leave_view.ts";

export type RailCardId = "channels" | "direct_messages";

// Passing over a sign on the way elsewhere opens nothing.
export const CARD_OPEN_DELAY_MS = 120;
// Time to get from the sign to its card, even past its edge.
export const CARD_CLOSE_DELAY_MS = 250;

export type RailCards = {
    is_open: (id: RailCardId) => boolean;
    point_at: (id: RailCardId) => void;
    point_elsewhere: () => void;
    press: (id: RailCardId) => void;
    // Keeps the open card, such as for the focus in it, or a menu that
    // is open from it.
    hold: () => void;
    close: () => void;
};

export function create_rail_cards(options: {
    rail: () => HTMLElement | undefined;
    // Moves the focus into the card that a press has opened, and back
    // to its sign.
    focus_card: (id: RailCardId) => void;
    focus_sign: (id: RailCardId) => void;
}): RailCards {
    const [opened, set_opened] = createSignal<{id: RailCardId; is_held: boolean} | undefined>(
        undefined,
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(timer);
    });
    function close(): void {
        clearTimeout(timer);
        set_opened(undefined);
    }

    function rail_has_focus(): boolean {
        return options.rail()?.contains(document.activeElement) === true;
    }
    function show(id: RailCardId, card: {is_held: boolean; takes_focus: boolean}): void {
        set_opened({id, is_held: card.is_held});
        flush();
        if (card.takes_focus) {
            options.focus_card(id);
        }
    }

    on_leave_view_while(() => opened() !== undefined, close);
    onSettled(() => {
        const on_pointerdown = (event: PointerEvent): void => {
            // A menu that is open from the card is outside it.
            if (
                event.target instanceof Node &&
                options.rail()?.contains(event.target) !== true &&
                open_popover_anchor() === undefined
            ) {
                close();
            }
        };
        document.addEventListener("pointerdown", on_pointerdown);
        return () => {
            document.removeEventListener("pointerdown", on_pointerdown);
        };
    });
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        run() {
            const card = opened();
            if (card === undefined || open_popover_anchor() !== undefined) {
                return false;
            }
            // A menu that was open from the card, or a row that is gone,
            // leaves the focus nowhere.
            const had_focus =
                rail_has_focus() || (card.is_held && document.activeElement === document.body);
            close();
            if (had_focus) {
                options.focus_sign(card.id);
            }
            return true;
        },
    });

    return {
        is_open: (id) => opened()?.id === id,
        point_at(id) {
            clearTimeout(timer);
            if (opened()?.id !== id) {
                timer = setTimeout(() => {
                    // The menu would be left without the row it is for.
                    if (opened() !== undefined && open_popover_anchor() !== undefined) {
                        return;
                    }
                    // A focus in the other card goes along.
                    const is_held = opened()?.is_held === true;
                    show(id, {is_held, takes_focus: is_held && rail_has_focus()});
                }, CARD_OPEN_DELAY_MS);
            }
        },
        point_elsewhere() {
            clearTimeout(timer);
            if (opened()?.is_held !== true) {
                timer = setTimeout(close, CARD_CLOSE_DELAY_MS);
            }
        },
        press(id) {
            clearTimeout(timer);
            const card = opened();
            if (card?.id === id && card.is_held) {
                close();
                return;
            }
            show(id, {is_held: true, takes_focus: true});
        },
        hold() {
            clearTimeout(timer);
            set_opened((card) => (card === undefined ? undefined : {...card, is_held: true}));
        },
        close,
    };
}
