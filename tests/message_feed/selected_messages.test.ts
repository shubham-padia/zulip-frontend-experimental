// @vitest-environment jsdom

import {createRoot, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {create_selected_messages} from "../../src/message_feed/selected_messages.ts";

let dispose = (): void => undefined;

afterEach(() => {
    dispose();
    document.body.replaceChildren();
});

function select(start: string, end: string): void {
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(document.querySelector(start)!, 0, document.querySelector(end)!, 1);
    document.dispatchEvent(new Event("selectionchange"));
    flush();
}

it("gives the first and last messages of the selection in the feed", () => {
    document.body.innerHTML = `
        <p id="outside">Elsewhere</p>
        <div id="feed">
            <div class="message-row" data-message-id="1"><p id="one">One</p></div>
            <div class="message-row" data-message-id="2"><p id="two">Two</p></div>
            <div class="message-row" data-message-id="3"><p id="three">Three</p></div>
        </div>`;
    const feed = document.querySelector<HTMLElement>("#feed")!;
    const selected = createRoot((dispose_root) => {
        dispose = dispose_root;
        return create_selected_messages(() => feed);
    });
    flush();
    expect(selected()).toEqual([]);

    select("#two", "#two");
    expect(selected()).toEqual([2, 2]);
    select("#one", "#three");
    expect(selected()).toEqual([1, 3]);
    // Upwards.
    select("#three", "#two");
    expect(selected()).toEqual([2, 3]);

    select("#outside", "#outside");
    expect(selected()).toEqual([]);

    select("#one", "#one");
    document.getSelection()!.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
    flush();
    expect(selected()).toEqual([]);
});
