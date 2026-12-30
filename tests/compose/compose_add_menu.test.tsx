// @vitest-environment jsdom

import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ComposeTool} from "../../src/compose/compose_tool.ts";
import {set_language} from "../../src/i18n.ts";
import {PollIcon} from "../../src/icons.tsx";
import {AddMenuWith, add_button, add_menu_item} from "../fixtures/compose_tools.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";

let dispose: (() => void) | undefined;

beforeEach(stub_popover_api);

afterEach(async () => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    await set_language("en");
});

function make_tool(name: string, tool: Partial<ComposeTool> = {}): ComposeTool {
    return {
        class: `tool-${name}`,
        label: {defaultMessage: `Add ${name}`},
        word: {defaultMessage: name},
        icon: PollIcon,
        use: vi.fn(),
        ...tool,
    };
}

function mount(tools: ComposeTool[]): void {
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(() => <AddMenuWith tools={() => tools} />, container);
    flush();
}

const words = (): (string | null)[] =>
    [...document.querySelectorAll(".compose-tile")].map((tile) => tile.textContent);

function press(key: string, options: KeyboardEventInit = {}): void {
    document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, ...options}),
    );
    flush();
}

function described_by(element: HTMLElement): string | null | undefined {
    return document.querySelector(`[id="${CSS.escape(element.getAttribute("aria-describedby")!)}"]`)
        ?.textContent;
}

describe("ComposeAddMenu", () => {
    it("shows the tools that the organization has as tiles", () => {
        mount([
            make_tool("A"),
            make_tool("B", {is_offered: () => false}),
            make_tool("C", {note: () => "About C."}),
        ]);
        const first = add_menu_item("tool-A")!;
        expect(words()).toEqual(["A", "C"]);
        expect(first.getAttribute("aria-label")).toBe("Add A");
        expect(first.dataset["tooltip"]).toBe("Add A");
        const third = add_menu_item("tool-C")!;
        expect(third.dataset["tooltip"]).toBe("Add C");
        expect(third.dataset["tooltipNote"]).toBe("About C.");
        expect(described_by(third)).toBe("About C.");
    });

    it("moves in rows of four, through tools that can't be used now too", () => {
        const use = vi.fn();
        const names = ["A", "B", "C", "D", "E", "F"];
        mount(
            names.map((name) =>
                make_tool(
                    name,
                    name === "B" ? {use, is_disabled: () => true, note: () => "No room."} : {},
                ),
            ),
        );
        add_menu_item("tool-A")!.focus();
        press("ArrowRight");
        expect(document.activeElement).toBe(add_menu_item("tool-B"));
        add_menu_item("tool-B")!.click();
        flush();
        expect(use).not.toHaveBeenCalled();
        expect(document.querySelector(".compose-tiles-note")!.textContent).toBe("No room.");
        expect(words()).toEqual(names);
        press("ArrowDown");
        expect(document.activeElement).toBe(add_menu_item("tool-F"));
        // The browser's Back.
        press("ArrowLeft", {altKey: true});
        expect(document.activeElement).toBe(add_menu_item("tool-F"));
    });

    it("uses a tool, closes, and gives the focus back", () => {
        const tool = make_tool("A");
        mount([tool]);
        add_menu_item("tool-A")!.click();
        flush();
        expect(tool.use).toHaveBeenCalledWith(add_button(), {by_keyboard: false});
        expect(words()).toEqual([]);
        expect(document.activeElement).toBe(add_button());
    });

    it("says the whole name where the word is not translated", async () => {
        await set_language("de");
        mount([make_tool("Poll", {label: {defaultMessage: "Add poll"}})]);
        add_menu_item("tool-Poll");
        expect(words()).toEqual(["Umfrage hinzufügen"]);
    });
});
