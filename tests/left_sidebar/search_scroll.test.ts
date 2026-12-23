// @vitest-environment jsdom

import {createRoot, createSignal, flush} from "solid-js";
import {expect, it} from "vitest";

import {use_search_scroll} from "../../src/left_sidebar/search_scroll.ts";

it("starts a search at the top, and goes back where the user was after it", () => {
    let scroller: HTMLElement | undefined;
    const [term, set_term] = createSignal("");
    const search = (text: string): void => {
        set_term(text);
        flush();
    };
    const dispose = createRoot((dispose_root) => {
        use_search_scroll(() => scroller, term);
        return dispose_root;
    });
    flush();
    // Before the sidebar is there.
    search("x");
    search("");

    scroller = document.createElement("div");
    scroller.scrollTop = 300;
    search("d");
    expect(scroller.scrollTop).toBe(0);
    scroller.scrollTop = 40;
    search("de");
    expect(scroller.scrollTop).toBe(0);
    search("");
    expect(scroller.scrollTop).toBe(300);
    dispose();
});
