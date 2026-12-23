// Where the list of a settings dropdown goes, and when it closes for
// what happens outside of it.

import {onCleanup} from "solid-js";

import {aligned_left} from "../../layout/page_direction.ts";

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
    // Moves the open list to its place.
    place: () => void;
    // Keeps the list in its place, until stop.
    listen: () => void;
    stop: () => void;
};

export function create_dropdown_placement(options: {
    get_button: () => HTMLElement | undefined;
    get_popover: () => HTMLElement | undefined;
    has_search: () => boolean;
    // After a press outside of the list, or once its button is gone.
    on_leave: () => void;
}): DropdownPlacement {
    let stop_listening: (() => void) | undefined;

    function place(): void {
        const button = options.get_button();
        const popover = options.get_popover();
        if (button === undefined || popover === undefined) {
            return;
        }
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

    function listen(): void {
        const on_pointerdown = (event: PointerEvent): void => {
            const target = event.target;
            if (
                target instanceof Node &&
                (options.get_popover()?.contains(target) === true ||
                    options.get_button()?.contains(target) === true)
            ) {
                return;
            }
            options.on_leave();
        };
        const on_layout_change = (event: Event): void => {
            if (
                event.target instanceof Node &&
                options.get_popover()?.contains(event.target) === true
            ) {
                return;
            }
            if (options.get_button()?.isConnected !== true) {
                options.on_leave();
                return;
            }
            place();
        };
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        window.addEventListener("scroll", on_layout_change, {capture: true});
        window.addEventListener("resize", on_layout_change);
        stop_listening = () => {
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
    return {place, listen, stop};
}
