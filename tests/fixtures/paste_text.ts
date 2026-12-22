import {flush} from "solid-js";

export function paste_text(input: HTMLInputElement, text: string): Event {
    const event = new Event("paste", {bubbles: true, cancelable: true});
    Object.defineProperty(event, "clipboardData", {value: {getData: () => text}});
    input.dispatchEvent(event);
    flush();
    return event;
}
