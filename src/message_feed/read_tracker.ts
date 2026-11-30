// Marks messages as read once they are on screen while the window has
// focus, as Zulip's web app does. Visible messages are batched into
// one request.

// Wait this long after scrolling stops, so that messages scrolled
// past quickly are not marked as read.
const MARK_AS_READ_DELAY_MS = 200;

// A tall message counts as seen once this much of it is on screen.
const SEEN_HEIGHT_PX = 120;

// Steps of 10%, so that a message taller than the viewport is checked
// again as it scrolls into view.
const THRESHOLDS = Array.from({length: 11}, (_, step) => step / 10);

export type ReadTracker = {
    // Starts watching a message's row; returns a function that stops.
    observe: (element: Element, message_id: number) => () => void;
    dispose: () => void;
};

export function create_read_tracker(options: {
    is_unread: (message_id: number) => boolean;
    mark_as_read: (message_ids: number[]) => Promise<void>;
}): ReadTracker {
    const message_ids = new WeakMap<Element, number>();
    const visible = new Set<number>();
    // Ids in a request that has not finished, so that a message is
    // not sent twice. Once the request ends, the unread state says
    // whether to send it again: the data layer restores a message as
    // unread when marking it fails.
    const in_flight = new Set<number>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function send(): Promise<void> {
        timer = undefined;
        if (!document.hasFocus()) {
            return;
        }
        const ids = [...visible].filter((id) => !in_flight.has(id) && options.is_unread(id));
        if (ids.length === 0) {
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
        }, MARK_AS_READ_DELAY_MS);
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

    window.addEventListener("focus", schedule);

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
        dispose() {
            observer.disconnect();
            window.removeEventListener("focus", schedule);
            clearTimeout(timer);
        },
    };
}
