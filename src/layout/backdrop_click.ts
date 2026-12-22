// The handlers that close an overlay on a click on its backdrop. As
// Zulip's mouse_drag.is_drag, a mouse press that selects text does
// not count, though it may start or end outside the overlay's box:
// the browser then reports a click on the backdrop, which contains
// both ends.
export function create_backdrop_click(
    close: () => void,
    // Whether a target is the backdrop, if that is more than the
    // element that has the handlers.
    is_backdrop: (event: {target: EventTarget; currentTarget: EventTarget}) => boolean = (event) =>
        event.target === event.currentTarget,
): {
    onPointerDown: (event: PointerEvent & {target: Element; currentTarget: Element}) => void;
    onPointerUp: (event: PointerEvent & {target: Element; currentTarget: Element}) => void;
    onClick: (event: MouseEvent & {target: Element; currentTarget: Element}) => void;
} {
    let touched_content = false;
    return {
        onPointerDown(event) {
            touched_content = !is_backdrop(event);
        },
        onPointerUp(event) {
            touched_content ||= !is_backdrop(event);
        },
        onClick(event) {
            if (is_backdrop(event) && !touched_content) {
                close();
            }
        },
    };
}
