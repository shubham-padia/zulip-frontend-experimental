// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it} from "vitest";

import {pass_on_clicks_while_scrolling} from "../../src/message_feed/clicks_while_scrolling.ts";

let clicks: string[];
let scroller: HTMLElement;
let content: HTMLElement;
let under_pointer: Element | null;
let stop: () => void;

beforeEach(() => {
    clicks = [];
    scroller = document.createElement("div");
    scroller.innerHTML = '<div><a href="#one">one</a><button>two</button></div>';
    document.body.append(scroller);
    content = scroller.querySelector("div")!;
    under_pointer = content.querySelector("a");
    // jsdom does no layout.
    document.elementFromPoint = () => under_pointer;
    document.body.addEventListener("click", on_click);
    stop = pass_on_clicks_while_scrolling(scroller);
});

afterEach(() => {
    stop();
    document.body.removeEventListener("click", on_click);
    document.body.replaceChildren();
    Reflect.deleteProperty(document, "elementFromPoint");
});

function on_click(event: MouseEvent): void {
    event.preventDefault();
    const name = event.target instanceof Element ? event.target.tagName : "";
    clicks.push(`${event.ctrlKey ? "ctrl " : ""}${name}`);
}

function press(target: Element): void {
    target.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
}

function release(target: Element): void {
    target.dispatchEvent(
        new MouseEvent("click", {bubbles: true, cancelable: true, ctrlKey: true, detail: 1}),
    );
}

it("gives a click while the feed scrolls to what was pressed", () => {
    content.style.pointerEvents = "none";
    press(scroller);
    expect(content.style.pointerEvents).toBe("");
    release(scroller);
    expect(clicks).toEqual(["ctrl A"]);
});

it("leaves a click alone if the feed scrolled on under the pointer", () => {
    content.style.pointerEvents = "none";
    press(scroller);
    under_pointer = content.querySelector("button");
    release(scroller);
    expect(clicks).toEqual(["ctrl DIV"]);
});

it("leaves other clicks alone", () => {
    press(content.querySelector("a")!);
    release(content.querySelector("a")!);
    // Beside the messages.
    press(scroller);
    release(scroller);
    expect(clicks).toEqual(["ctrl A", "ctrl DIV"]);
});
