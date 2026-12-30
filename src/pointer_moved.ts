// The browser also sends pointer events for a pointer that is still, as
// what is under it scrolls or changes. These tell a move by the user.

let last: {x: number; y: number} | undefined;
const waiting = new Set<() => void>();

// The position is noted once everything else has seen the event.
export function install_pointer_moved(page: Window): void {
    const note = ({clientX: x, clientY: y}: PointerEvent): void => {
        last = {x, y};
    };
    page.addEventListener("pointermove", (event) => {
        if (has_pointer_moved(event)) {
            note(event);
            const callbacks = [...waiting];
            waiting.clear();
            for (const callback of callbacks) {
                callback();
            }
        }
    });
    page.addEventListener("pointerdown", note);
}

export function has_pointer_moved({clientX: x, clientY: y}: PointerEvent): boolean {
    return last === undefined || x !== last.x || y !== last.y;
}

// Calls back once, at the pointer's next move. Returns what stops it.
export function on_next_pointer_move(callback: () => void): () => void {
    waiting.add(callback);
    return () => {
        waiting.delete(callback);
    };
}
