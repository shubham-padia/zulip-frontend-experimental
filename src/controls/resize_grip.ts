// The small grip on an edge that can be dragged, which shows right
// where the pointer is. resize_handles.css draws it.

// Call it as the pointer moves over the edge, or drags it.
export function move_resize_grip(event: PointerEvent & {currentTarget: HTMLElement}): void {
    const edge = event.currentTarget;
    const rect = edge.getBoundingClientRect();
    edge.style.setProperty("--resize-grip-x", `${event.clientX - rect.left}px`);
    edge.style.setProperty("--resize-grip-y", `${event.clientY - rect.top}px`);
}
