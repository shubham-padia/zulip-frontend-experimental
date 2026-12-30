// Which card is open beside the narrow sidebar. Pointing at a sign
// opens its card for as long as the pointer is there; a press on the
// sign holds it open, until a press elsewhere.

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
    // Keeps the open card, such as while a menu is open from it.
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
            const had_focus = options.rail()?.contains(document.activeElement) === true;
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
            const card = opened();
            if (card?.id !== id && card?.is_held !== true) {
                timer = setTimeout(() => {
                    set_opened({id, is_held: false});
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
            set_opened({id, is_held: true});
            flush();
            options.focus_card(id);
        },
        hold() {
            clearTimeout(timer);
            set_opened((card) => (card === undefined ? undefined : {...card, is_held: true}));
        },
        close,
    };
}
