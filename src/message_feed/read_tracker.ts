// Marks every message of the feed as read once its newest message is
// on screen while the user looks at it, as the web app's
// unread_ops.process_visible. Before that, messages on screen stay
// unread until the selection moves past them, which feed_navigation.ts
// handles: the user may not have got to them yet.

// Wait this long after scrolling stops, as the web app's
// scroll_finish.
const SCROLL_FINISHED_DELAY_MS = 100;

// A tall message counts as on screen once this much of it is.
const SEEN_HEIGHT_PX = 120;

// Steps of 10%, so that a message taller than the viewport is checked
// again as it scrolls into view.
const THRESHOLDS = Array.from({length: 11}, (_, step) => step / 10);

// As the web app's viewport_is_visible_and_focused: a dialog or an
// overlay, such as the settings, covers the feed.
function is_user_looking(): boolean {
    return (
        document.hasFocus() && document.querySelector("dialog[open], [aria-modal='true']") === null
    );
}

export type ReadTracker = {
    // Starts watching a message's row; returns a function that stops.
    observe: (element: Element, message_id: number) => () => void;
    // Checks the messages on screen after the feed moved by itself.
    check: () => void;
    // Checks them after the user did something, such as scrolling. This
    // also reads messages of a feed read before that were marked as
    // unread since, such as in another window.
    refresh: () => void;
    dispose: () => void;
};

export function create_read_tracker(options: {
    is_unread: (message_id: number) => boolean;
    mark_as_read: (message_ids: number[]) => Promise<void>;
    // Tells the feed which messages are on screen, before it is asked
    // whether it marks messages as read.
    note_visible: (visible: ReadonlySet<number>) => void;
    can_mark_messages_read: () => boolean;
    // Whether the end of a message on screen is, too.
    is_end_visible: (message_id: number) => boolean;
    // Runs when the feed was read to its end but does not mark its
    // unread messages as read, so that it can say so.
    on_unread_not_marked: () => void;
    // The feed's message ids, oldest first, once it reaches the
    // newest message; undefined before.
    newest_loaded_ids: () => readonly number[] | undefined;
}): ReadTracker {
    const message_ids = new WeakMap<Element, number>();
    const visible = new Set<number>();
    // Ids in a request that has not finished, so that a message is
    // not sent twice. Once the request ends, the unread state says
    // whether to send it again: the data layer restores a message as
    // unread when marking it fails.
    const in_flight = new Set<number>();
    // The newest message when the feed was last read to its end.
    let read_to_id: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function send(): Promise<void> {
        timer = undefined;
        if (!is_user_looking()) {
            return;
        }
        options.note_visible(visible);
        const loaded_ids = options.newest_loaded_ids();
        const last_id = loaded_ids?.at(-1);
        if (
            loaded_ids === undefined ||
            last_id === undefined ||
            !visible.has(last_id) ||
            !options.is_end_visible(last_id)
        ) {
            return;
        }
        if (last_id === read_to_id) {
            return;
        }
        read_to_id = last_id;
        const ids = loaded_ids.filter((id) => !in_flight.has(id) && options.is_unread(id));
        if (ids.length === 0) {
            return;
        }
        if (!options.can_mark_messages_read()) {
            options.on_unread_not_marked();
            return;
        }
        for (const id of ids) {
            in_flight.add(id);
        }
        try {
            await options.mark_as_read(ids);
        } catch {
            // The messages are unread again, and seeing them again
            // retries.
        } finally {
            for (const id of ids) {
                in_flight.delete(id);
            }
        }
    }

    function schedule(): void {
        if (visible.size === 0 || !document.hasFocus()) {
            return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
            void send();
        }, SCROLL_FINISHED_DELAY_MS);
    }

    function refresh(): void {
        read_to_id = undefined;
        schedule();
    }

    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                const id = message_ids.get(entry.target);
                // An entry can arrive just after its row stopped being
                // watched.
                if (id === undefined) {
                    continue;
                }
                const seen =
                    entry.isIntersecting &&
                    (entry.intersectionRatio >= 0.5 ||
                        entry.intersectionRect.height >= SEEN_HEIGHT_PX);
                if (seen) {
                    visible.add(id);
                } else {
                    visible.delete(id);
                }
            }
            schedule();
        },
        {threshold: THRESHOLDS},
    );

    window.addEventListener("focus", refresh);

    return {
        observe(element, message_id) {
            message_ids.set(element, message_id);
            observer.observe(element);
            return () => {
                observer.unobserve(element);
                message_ids.delete(element);
                visible.delete(message_id);
            };
        },
        check: schedule,
        refresh,
        dispose() {
            observer.disconnect();
            window.removeEventListener("focus", refresh);
            clearTimeout(timer);
        },
    };
}
