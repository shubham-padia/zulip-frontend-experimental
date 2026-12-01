import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    KeyboardShortcutsDialog,
    keyboard_shortcuts_overlay,
} from "../../src/hotkeys/keyboard_shortcuts.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.restoreAllMocks();
});

function render(): HTMLElement {
    const state = make_app_state();
    rendered = render_with_app(
        () => <KeyboardShortcutsDialog overlay={keyboard_shortcuts_overlay(state)} />,
        {state},
    );
    return rendered.container.querySelector(".keyboard-shortcuts")!;
}

function row_keys(dialog: HTMLElement, section: string, description: string): string {
    const table = [...dialog.querySelectorAll(".keyboard-shortcuts-table")].find(
        (candidate) => candidate.querySelector("caption")?.textContent === section,
    )!;
    const row = [...table.querySelectorAll(".keyboard-shortcuts-row")].find(
        (candidate) =>
            candidate.querySelector(".keyboard-shortcuts-description")?.textContent === description,
    )!;
    return row.querySelector(".keyboard-shortcuts-keys")!.textContent;
}

describe("KeyboardShortcutsDialog", () => {
    it("lists the shortcuts in Zulip's sections", () => {
        const dialog = render();
        expect(
            [...dialog.querySelectorAll("caption")].map((caption) => caption.textContent),
        ).toEqual([
            "The basics",
            "Search",
            "Scrolling",
            "Navigation",
            "Composing messages",
            "Message actions",
            "Drafts",
            "Menus",
            "Channel settings",
        ]);
        expect(row_keys(dialog, "Search", "Initiate a search")).toBe("CtrlKor/");
        expect(row_keys(dialog, "Search", "Filter left sidebar")).toBe("Q");
        expect(row_keys(dialog, "Search", "Filter users")).toBe("W");
        expect(row_keys(dialog, "The basics", "Go to your home view")).toBe("Ctrl[orEsc");
        expect(row_keys(dialog, "Navigation", "Cycle between channel views")).toBe(
            "ShiftAorShiftD",
        );
        expect(row_keys(dialog, "Navigation", "Go to inbox")).toBe("ShiftI");
        expect(row_keys(dialog, "Navigation", "Go to recent conversations")).toBe("T");
        expect(row_keys(dialog, "Navigation", "Go to mentions")).toBe("Ctrl@");
        expect(row_keys(dialog, "Navigation", "Go to starred messages")).toBe("*");
        expect(row_keys(dialog, "Navigation", "Go to direct message feed")).toBe("ShiftP");
        expect(row_keys(dialog, "Navigation", "Zoom to message in conversation context")).toBe("Z");
        expect(row_keys(dialog, "Menus", "Toggle the gear menu")).toBe("G");
        expect(row_keys(dialog, "Scrolling", "Go back through viewing history")).toBe("Alt←");
    });

    it("names a Mac's keys, keeping Ctrl for Ctrl+[", () => {
        vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
        const dialog = render();
        expect(row_keys(dialog, "Search", "Initiate a search")).toBe("⌘Kor/");
        expect(row_keys(dialog, "The basics", "Go to your home view")).toBe("Ctrl[orEsc");
        expect(row_keys(dialog, "Composing messages", "Toggle preview mode")).toBe("⌥P");
        expect(row_keys(dialog, "Scrolling", "Go back through viewing history")).toBe("⌘←");
    });
});
