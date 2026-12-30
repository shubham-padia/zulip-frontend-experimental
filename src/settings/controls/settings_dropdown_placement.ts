// Where the list of a settings dropdown goes, and when it closes for
// what happens outside of it. On a narrow screen, it is a sheet, as
// every popover.

import {onCleanup} from "solid-js";

import {aligned_left} from "../../layout/page_direction.ts";
import {
    end_popover,
    ignore_rest_of_tap,
    is_sheet_mode,
    place_popover,
} from "../../popovers/popover_sheet.ts";
import {watch_sheet_closing} from "../../popovers/sheet_gestures.ts";

// As the web app, the list shows at most this many pixels of options.
export const LIST_MAX_HEIGHT_PX = 210;
// The filter and its padding, which the list needs room for too.
const SEARCH_HEIGHT_PX = 50;
const WINDOW_EDGE_PX = 8;

// Where the list goes, as the web app's dropdown: over the button,
// downwards, when the full list fits below the button's top;
// otherwise above the button if there is more room there.
export function place_dropdown_list(
    button: {left: number; top: number; bottom: number},
    window_height: number,
    with_search: boolean,
): {top: number | undefined; bottom: number | undefined; list_height: number} {
    const search_height = with_search ? SEARCH_HEIGHT_PX : 0;
    const top_space = button.top - search_height - WINDOW_EDGE_PX;
    const bottom_space = window_height - button.top - search_height - WINDOW_EDGE_PX;
    if (bottom_space > LIST_MAX_HEIGHT_PX || bottom_space >= top_space) {
        return {
            top: button.top,
            bottom: undefined,
            list_height: Math.min(LIST_MAX_HEIGHT_PX, bottom_space),
        };
    }
    return {
        top: undefined,
        bottom: window_height - button.top,
        list_height: Math.min(LIST_MAX_HEIGHT_PX, top_space),
    };
}

type DropdownPlacement = {
    // Moves the open list to its place, and keeps it there until stop.
    start: () => void;
    stop: () => void;
};

export function create_dropdown_placement(options: {
    get_button: () => HTMLElement | undefined;
    get_popover: () => HTMLElement | undefined;
    has_search: () => boolean;
    // After a press outside of the list, or once its button is gone.
    on_leave: () => void;
    // After what closes a sheet, such as a phone's Back button.
    on_dismiss: () => void;
}): DropdownPlacement {
    let stop_listening: (() => void) | undefined;

    function place_by_button(button: HTMLElement, popover: HTMLElement): void {
        const rect = button.getBoundingClientRect();
        const position = place_dropdown_list(rect, window.innerHeight, options.has_search());
        const left = aligned_left(rect, popover.offsetWidth, "start", WINDOW_EDGE_PX);
        popover.style.setProperty("left", `${left}px`);
        popover.style.setProperty("top", position.top === undefined ? "auto" : `${position.top}px`);
        popover.style.setProperty(
            "bottom",
            position.bottom === undefined ? "auto" : `${position.bottom}px`,
        );
        popover.style.setProperty("--settings-dropdown-list-height", `${position.list_height}px`);
    }

    function start(): void {
        const button = options.get_button();
        const popover = options.get_popover();
        if (button === undefined || popover === undefined) {
            return;
        }
        const place = (): void => {
            place_popover(popover, () => {
                place_by_button(button, popover);
            });
        };
        place();
        const stop_sheet_closing = watch_sheet_closing(popover, options.on_dismiss);
        const on_pointerdown = (event: PointerEvent): void => {
            const target = event.target;
            if (target instanceof Node && (popover.contains(target) || button.contains(target))) {
                return;
            }
            // In a dialog, no scrim is over what is behind the sheet.
            if (is_sheet_mode()) {
                ignore_rest_of_tap();
            }
            options.on_leave();
        };
        const on_layout_change = (event: Event): void => {
            if (event.target instanceof Node && popover.contains(event.target)) {
                return;
            }
            if (!button.isConnected) {
                options.on_leave();
                return;
            }
            place();
        };
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        window.addEventListener("scroll", on_layout_change, {capture: true});
        window.addEventListener("resize", on_layout_change);
        stop_listening = () => {
            stop_sheet_closing();
            end_popover(popover);
            document.removeEventListener("pointerdown", on_pointerdown, true);
            window.removeEventListener("scroll", on_layout_change, true);
            window.removeEventListener("resize", on_layout_change);
        };
    }

    function stop(): void {
        stop_listening?.();
        stop_listening = undefined;
    }

    onCleanup(stop);
    return {start, stop};
}
