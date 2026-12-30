import {afterEach, describe, expect, it, vi} from "vitest";

import {
    KeyboardShortcutsList,
    shortcut_sections,
    shortcut_text,
} from "../../src/hotkeys/keyboard_shortcuts.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.restoreAllMocks();
});

function render(): HTMLElement {
    const state = make_app_state();
    rendered = render_with_app(() => <KeyboardShortcutsList sections={shortcut_sections()} />, {
        state,
    });
    return rendered.container;
}

function row_keys(dialog: HTMLElement, section: string, description: string): string {
    const table = [...dialog.querySelectorAll(".help-table")].find(
        (candidate) => candidate.querySelector("caption")?.textContent === section,
    )!;
    const row = [...table.querySelectorAll(".help-table-row")].find(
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
            "Recent conversations",
            "Drafts",
            "Menus",
            "Channel settings",
        ]);
        expect(row_keys(dialog, "Recent conversations", "Filter topics")).toBe("T");
        expect(row_keys(dialog, "Menus", "Open personal menu")).toBe("G→");
        expect(row_keys(dialog, "Menus", "Open help menu")).toBe("G←");
        expect(row_keys(dialog, "Composing messages", "Use or create a saved snippet")).toBe(
            "Ctrl'",
        );
        expect(row_keys(dialog, "Composing messages", "Send message")).toBe("TabEnterorCtrlEnter");
        expect(row_keys(dialog, "The basics", "Paste as plain text")).toBe("CtrlShiftV");
        const link = dialog.querySelector<HTMLAnchorElement>(".info-overlay-docs-link")!;
        expect(link.href).toBe("http://localhost:9991/help/keyboard-shortcuts");
        expect(link.textContent).toBe("Detailed keyboard shortcuts documentation");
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

    it("has keys by the names that people call them", () => {
        const preview = shortcut_sections()
            .flatMap((section) => section.rows)
            .find((shortcut) => shortcut.description() === "Toggle preview mode")!;
        expect(shortcut_text(preview).split(/\s+/)).toEqual([
            "Toggle",
            "preview",
            "mode",
            "Alt",
            "P",
            "",
        ]);
        vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
        expect(shortcut_text(preview)).toContain("⌥ Option");
    });
});
