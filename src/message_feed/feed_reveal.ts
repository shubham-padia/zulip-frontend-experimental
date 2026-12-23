// When the messages of a feed that opens can be seen. The list draws
// some blocks to measure them, scrolls to where the feed opens, and
// draws and measures the blocks there, which can take some frames.
// Until they stay in their place, the user would see the messages
// jump and disappear.

import type {Accessor} from "solid-js";
import {createSignal, onCleanup} from "solid-js";

// After as many frames, the messages show even if they still move.
const MAX_FRAMES = 20;

type BlocksInView = {
    // To tell whether they moved.
    places: string;
    // Whether they are all there, without a gap at an end.
    fill_view: boolean;
};

// Undefined while there is no block in view, or one that the list
// hides, as it is not measured yet.
function blocks_in_view(scroller: HTMLElement): BlocksInView | undefined {
    const view = scroller.getBoundingClientRect();
    const content = scroller.firstElementChild;
    if (content === null) {
        return undefined;
    }
    const places: number[] = [];
    let start = Infinity;
    let end = -Infinity;
    for (const block of content.children) {
        const {top, bottom} = block.getBoundingClientRect();
        if (bottom <= view.top || top >= view.bottom) {
            continue;
        }
        if (block instanceof HTMLElement && block.style.visibility === "hidden") {
            return undefined;
        }
        places.push(Math.round(top), Math.round(bottom));
        start = Math.min(start, top);
        end = Math.max(end, bottom);
    }
    if (places.length === 0) {
        return undefined;
    }
    const all = content.getBoundingClientRect();
    return {
        places: places.join(" "),
        fill_view:
            start <= Math.max(all.top, view.top) + 1 &&
            end >= Math.min(all.bottom, view.bottom) - 1,
    };
}

export function create_feed_reveal(get_scroller: () => HTMLElement | null | undefined): {
    is_shown: Accessor<boolean>;
    // Call it once the feed scrolls to where it opens. The messages
    // show in the first frame in which it is there, or else once they
    // no longer move. Without measured heights is_in_place should say
    // no, as measuring moves the messages again.
    show_once_placed: (is_in_place: () => boolean) => void;
} {
    const [is_shown, set_is_shown] = createSignal(false);
    let frame: number | undefined;

    function show_once_placed(is_in_place: () => boolean): void {
        if (frame !== undefined) {
            return;
        }
        let frames_left = MAX_FRAMES;
        let previous: string | undefined;
        const check = (): void => {
            const scroller = get_scroller();
            const blocks = scroller ? blocks_in_view(scroller) : undefined;
            frames_left -= 1;
            if (
                frames_left === 0 ||
                (blocks !== undefined &&
                    (blocks.places === previous || (blocks.fill_view && is_in_place())))
            ) {
                set_is_shown(true);
                return;
            }
            previous = blocks?.places;
            frame = requestAnimationFrame(check);
        };
        frame = requestAnimationFrame(check);
    }
    onCleanup(() => {
        if (frame !== undefined) {
            cancelAnimationFrame(frame);
        }
    });

    return {is_shown, show_once_placed};
}
