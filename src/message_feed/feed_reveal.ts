// When the messages of a feed that opens can be seen. The list draws
// some blocks to measure them, scrolls to where the feed opens, and
// draws and measures the blocks there, which can take some frames.
// Until they stay in their place, the user would see the messages
// jump and disappear.

import type {Accessor} from "solid-js";
import {createSignal, onCleanup} from "solid-js";

// After as many frames, the messages show even if they still move.
const MAX_FRAMES = 20;

// Where the blocks in view are; undefined while there is none, or one
// that the list hides, as it is not measured yet.
function blocks_in_view(scroller: HTMLElement): string | undefined {
    const view = scroller.getBoundingClientRect();
    const places: number[] = [];
    const blocks = [...(scroller.firstElementChild?.children ?? [])];
    for (const block of blocks) {
        const {top, bottom} = block.getBoundingClientRect();
        if (bottom <= view.top || top >= view.bottom) {
            continue;
        }
        if (block instanceof HTMLElement && block.style.visibility === "hidden") {
            return undefined;
        }
        places.push(Math.round(top), Math.round(bottom));
    }
    return places.length === 0 ? undefined : places.join(" ");
}

export function create_feed_reveal(get_scroller: () => HTMLElement | null | undefined): {
    is_shown: Accessor<boolean>;
    // Call it once the feed scrolls to where it opens.
    show_once_still: () => void;
} {
    const [is_shown, set_is_shown] = createSignal(false);
    let frame: number | undefined;

    function show_once_still(): void {
        if (frame !== undefined) {
            return;
        }
        let frames_left = MAX_FRAMES;
        let previous: string | undefined;
        const check = (): void => {
            const scroller = get_scroller();
            const places = scroller ? blocks_in_view(scroller) : undefined;
            frames_left -= 1;
            if (frames_left === 0 || (places !== undefined && places === previous)) {
                set_is_shown(true);
                return;
            }
            previous = places;
            frame = requestAnimationFrame(check);
        };
        frame = requestAnimationFrame(check);
    }
    onCleanup(() => {
        if (frame !== undefined) {
            cancelAnimationFrame(frame);
        }
    });

    return {is_shown, show_once_still};
}
