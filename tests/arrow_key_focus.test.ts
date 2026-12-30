// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it} from "vitest";

import {move_focus_with_arrow_key} from "../src/arrow_key_focus.ts";

let list: HTMLElement;

beforeEach(() => {
    document.body.innerHTML = `
        <button id="outside"></button>
        <div id="list" tabindex="-1">
            <button id="header"></button>
            <div class="item"><button class="row" id="iago"></button><button id="menu"></button></div>
            <div class="item"><button class="row" id="hamlet"></button></div>
            <a id="link" href="#all"></a>
            <div class="item"><button class="row" id="othello"></button></div>
        </div>
    `;
    list = document.querySelector<HTMLElement>("#list")!;
});

afterEach(() => {
    document.body.replaceChildren();
});

function is_in_element(
    event: KeyboardEvent,
): event is KeyboardEvent & {currentTarget: HTMLElement} {
    return event.currentTarget instanceof HTMLElement;
}

// The id of what has the focus after the key, and whether the list
// took the key.
function press(from: string, key: string, init: KeyboardEventInit = {}): [string, boolean] {
    document.querySelector<HTMLElement>(`#${from}`)!.focus();
    const event = new KeyboardEvent("keydown", {key, cancelable: true, ...init});
    list.addEventListener(
        "keydown",
        (list_event) => {
            if (is_in_element(list_event)) {
                move_focus_with_arrow_key(list_event, {
                    rows: [...list.querySelectorAll<HTMLElement>(".row")],
                    row_beside: (element) =>
                        element.closest(".item")?.querySelector<HTMLElement>(":scope .row"),
                });
            }
        },
        {once: true},
    );
    list.dispatchEvent(event);
    return [document.activeElement?.id ?? "", event.defaultPrevented];
}

it("moves from the list itself to its first or last row", () => {
    expect(press("list", "ArrowDown")).toEqual(["iago", true]);
    expect(press("list", "ArrowUp")).toEqual(["othello", true]);
});

it("moves between rows, and stops at the ends", () => {
    expect(press("iago", "ArrowDown")).toEqual(["hamlet", true]);
    expect(press("hamlet", "ArrowUp")).toEqual(["iago", true]);
    expect(press("iago", "ArrowUp")).toEqual(["iago", false]);
    expect(press("othello", "ArrowDown")).toEqual(["othello", false]);
});

it("moves from a control beside a row as from the row", () => {
    expect(press("menu", "ArrowDown")).toEqual(["hamlet", true]);
});

it("moves from anything else to the closest row", () => {
    expect(press("header", "ArrowDown")).toEqual(["iago", true]);
    expect(press("header", "ArrowUp")).toEqual(["header", false]);
    expect(press("link", "ArrowDown")).toEqual(["othello", true]);
    expect(press("link", "ArrowUp")).toEqual(["hamlet", true]);
});

it("leaves other keys, and a focus outside the list, alone", () => {
    expect(press("iago", "Enter")).toEqual(["iago", false]);
    expect(press("iago", "ArrowDown", {shiftKey: true})).toEqual(["iago", false]);
    expect(press("outside", "ArrowDown")).toEqual(["outside", false]);
});
