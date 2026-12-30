import {flush} from "solid-js";

// Drops what is of these types on the page. jsdom has no DragEvent.
export function drop_on_page(types: string[]): void {
    const event = new Event("drop", {bubbles: true});
    Object.defineProperty(event, "dataTransfer", {value: {types}});
    document.body.dispatchEvent(event);
    flush();
}
