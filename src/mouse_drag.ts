// Tells a drag of the mouse, such as to select text, from a click, as
// zulip/zulip's web/src/mouse_drag.ts (Apache-2.0). The browser sends
// a click for both when the drag ends on what it started on, or in
// something around both ends.

let press: {x: number; y: number} | undefined;

function is_drag(event: MouseEvent): boolean {
    // Clicks made with the keyboard or by code have no detail.
    if (press === undefined || event.detail === 0) {
        return false;
    }
    const distance = Math.abs(event.pageX - press.x) + Math.abs(event.pageY - press.y);
    const selection = document.getSelection();
    const has_selection = selection?.type === "Range" && selection.toString() !== "";
    // A quick click can move the mouse a little, so a short drag only
    // counts if it selected something.
    return distance > 20 || (distance > 2 && has_selection);
}

// Keeps track of where the mouse is pressed, for is_drag. A drag over
// a text-selectable-link, such as the name of a conversation, selects
// its text and does not follow it.
export function install_mouse_drag(document: Document): () => void {
    const handle_pointerdown = (event: PointerEvent): void => {
        press = {x: event.pageX, y: event.pageY};
    };
    const handle_click = (event: MouseEvent): void => {
        if (
            event.target instanceof Element &&
            event.target.closest(".text-selectable-link") !== null &&
            is_drag(event)
        ) {
            event.preventDefault();
            event.stopPropagation();
        }
    };
    document.addEventListener("pointerdown", handle_pointerdown, {capture: true});
    document.addEventListener("click", handle_click, {capture: true});
    return () => {
        press = undefined;
        document.removeEventListener("pointerdown", handle_pointerdown, {capture: true});
        document.removeEventListener("click", handle_click, {capture: true});
    };
}
