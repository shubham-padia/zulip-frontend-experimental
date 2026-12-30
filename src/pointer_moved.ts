// The browser also sends pointer events for a pointer that is still, as
// what is under it scrolls or changes. These tell a move by the user.

let last: {x: number; y: number} | undefined;

// The position is noted once everything else has seen the event.
export function install_pointer_moved(page: Window): void {
    const note = ({clientX: x, clientY: y}: PointerEvent): void => {
        last = {x, y};
    };
    page.addEventListener("pointermove", note);
    page.addEventListener("pointerdown", note);
}

export function has_pointer_moved({clientX: x, clientY: y}: PointerEvent): boolean {
    return x !== last?.x || y !== last.y;
}
