import {flush} from "solid-js";
import {vi} from "vitest";

// The tooltip that shows after the mouse has been over an element for
// some time, and is gone once it leaves. Needs fake timers.
export function hover_tooltip(element: Element, delay_ms: number): string | undefined {
    element.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
    vi.advanceTimersByTime(delay_ms);
    flush();
    const text = document.querySelector("[role='tooltip']")?.textContent;
    element.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
    vi.advanceTimersByTime(1000);
    flush();
    return text;
}
