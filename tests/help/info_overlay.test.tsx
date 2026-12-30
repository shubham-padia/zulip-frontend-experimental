import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {InfoOverlayDialog} from "../../src/help/info_overlay.tsx";
import {info_overlay} from "../../src/help/info_overlay_state.ts";
import {set_language} from "../../src/i18n.ts";
import {use_app} from "../../src/state/app_context.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {set_window_width, stub_media_queries} from "../fixtures/media_query.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    stub_media_queries(1024);
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    vi.unstubAllGlobals();
});

function Overlay(): JSX.Element {
    const {state} = use_app();
    return <InfoOverlayDialog overlay={info_overlay(state)} />;
}

function render_overlay(): {app: RenderedApp; dialog: HTMLDialogElement} {
    const app = render_with_app(() => <Overlay />);
    rendered = app;
    return {app, dialog: app.container.querySelector<HTMLDialogElement>(".info-overlay")!};
}

async function go_to(hash: string): Promise<void> {
    window.location.hash = hash;
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

function press(target: Element, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

function selected_tab(dialog: HTMLElement): string | null | undefined {
    return dialog.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
}

describe("InfoOverlayDialog", () => {
    it("names its tabs in a language chosen later", async () => {
        const {dialog} = render_overlay();
        const last_tab = (): string | null | undefined =>
            [...dialog.querySelectorAll('[role="tab"]')].at(-1)?.textContent;
        expect(last_tab()).toBe("Search filters");
        try {
            await set_language("de");
            flush();
            expect(last_tab()).toBe("Suchfilter");
        } finally {
            await set_language("en");
        }
    });

    it("closes when the user goes to another view", async () => {
        const {app, dialog} = render_overlay();
        info_overlay(app.state).open("keyboard-shortcuts");
        flush();
        await go_to("#message-formatting");
        expect(dialog.open).toBe(true);
        expect(selected_tab(dialog)).toBe("Message formatting");
        await go_to("#recent");
        expect(dialog.open).toBe(false);
        expect(window.location.hash).toBe("#recent");
    });

    it("opens on the tab asked for, and switches tabs", () => {
        const {app, dialog} = render_overlay();
        const overlay = info_overlay(app.state);
        expect(dialog.open).toBe(false);

        overlay.open("message-formatting");
        flush();
        expect(dialog.open).toBe(true);
        expect(dialog.getAttribute("aria-label")).toBe("Message formatting");
        expect(selected_tab(dialog)).toBe("Message formatting");
        expect(dialog.querySelector(".message-formatting")).not.toBeNull();
        expect(document.activeElement?.textContent).toBe("Message formatting");

        // The arrow keys switch tabs from anywhere in the overlay.
        press(dialog.querySelector(".info-overlay-body")!, "ArrowRight");
        expect(overlay.tab()).toBe("search-filters");
        expect(dialog.querySelector(".search-filters")).not.toBeNull();
        expect(dialog.querySelector(".message-formatting")).toBeNull();
        press(dialog.querySelector(".info-overlay-body")!, "ArrowRight");
        expect(overlay.tab()).toBe("keyboard-shortcuts");
        expect(dialog.querySelector(".keyboard-shortcuts-sections")).not.toBeNull();
        press(dialog.querySelector(".info-overlay-body")!, "ArrowLeft");
        expect(overlay.tab()).toBe("search-filters");

        dialog.querySelector<HTMLButtonElement>('[role="tab"]')!.click();
        flush();
        expect(overlay.tab()).toBe("keyboard-shortcuts");
    });

    it("finds a word in all three tabs", () => {
        const {app, dialog} = render_overlay();
        const overlay = info_overlay(app.state);
        overlay.open("keyboard-shortcuts");
        flush();
        const tabs = (): string[] =>
            [...dialog.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
        const rows = (): string[] =>
            [...dialog.querySelectorAll(".help-table-row")].map((row) => row.textContent);
        const field = dialog.querySelector<HTMLInputElement>(".filter-field-input")!;
        const type = (text: string): void => {
            field.value = text;
            field.dispatchEvent(new InputEvent("input", {bubbles: true}));
            flush();
        };

        const status = (): string => dialog.querySelector('[role="status"]')!.textContent;
        expect(status()).toBe("");
        type("starred");
        expect(rows()).toEqual(["Go to starred messages*"]);
        expect(tabs()).toEqual(["Keyboard shortcuts 1", "Message formatting", "Search filters 1"]);
        expect(status()).toBe("1 match in this tab");

        // What is found stays found in the other tabs.
        overlay.open("search-filters");
        flush();
        expect(rows()).toEqual(["is:starredNarrow to starred messages."]);
        overlay.open("message-formatting");
        flush();
        expect(rows()).toEqual([]);
        expect(dialog.querySelector(".centered-page-title")!.textContent).toBe(
            "No matches in this tab",
        );
        // The tabs that have it are one press away.
        const others = [...dialog.querySelectorAll<HTMLButtonElement>(".next-step")];
        expect(others.map((button) => button.textContent)).toEqual([
            "Keyboard shortcuts (1)",
            "Search filters (1)",
        ]);
        others[1]!.focus();
        others[1]!.click();
        flush();
        expect(document.activeElement).toBe(dialog.querySelector(".info-overlay-body"));
        expect(overlay.tab()).toBe("search-filters");
        type("nothing has this");
        expect(dialog.querySelector(".centered-page-title")!.textContent).toBe("No matches");
        expect(dialog.querySelector(".next-step")).toBeNull();
        overlay.open("message-formatting");
        flush();
        for (const text of ["emoji", "ctrl+b", "notifies all"]) {
            type(text);
            expect(rows(), text).toHaveLength(1);
        }

        // These keys belong to the text in the field.
        expect(press(field, "ArrowLeft").defaultPrevented).toBe(false);
        expect(press(field, "?").defaultPrevented).toBe(false);
        expect(overlay.tab()).toBe("message-formatting");

        // The next time, the overlay starts afresh. Escape closes the
        // dialog itself.
        dialog.close();
        flush();
        overlay.open("message-formatting");
        flush();
        expect(field.value).toBe("");
        expect(tabs()).toEqual(["Keyboard shortcuts", "Message formatting", "Search filters"]);
    });

    it("gives its tabs short names on a phone", () => {
        const {app, dialog} = render_overlay();
        info_overlay(app.state).open("message-formatting");
        set_window_width(390);
        flush();
        expect([...dialog.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent)).toEqual([
            "Shortcuts",
            "Formatting",
            "Search filters",
        ]);
        // The dialog keeps the whole name.
        expect(dialog.getAttribute("aria-label")).toBe("Message formatting");
    });

    it("switches tabs in reading order", () => {
        const {app, dialog} = render_overlay();
        const overlay = info_overlay(app.state);
        overlay.open("message-formatting");
        flush();
        document.documentElement.dir = "rtl";
        try {
            press(dialog.querySelector(".info-overlay-body")!, "ArrowLeft");
        } finally {
            document.documentElement.dir = "";
        }
        expect(overlay.tab()).toBe("search-filters");
    });

    it("closes with ?, the close button and the backdrop", () => {
        const {app, dialog} = render_overlay();
        const overlay = info_overlay(app.state);

        overlay.open("keyboard-shortcuts");
        flush();
        press(dialog.querySelector(".info-overlay-body")!, "?");
        expect(dialog.open).toBe(false);
        expect(overlay.tab()).toBeUndefined();

        overlay.open("keyboard-shortcuts");
        flush();
        dialog.querySelector<HTMLButtonElement>(".info-overlay-close")!.click();
        flush();
        expect(dialog.open).toBe(false);

        overlay.open("keyboard-shortcuts");
        flush();
        dialog.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        flush();
        expect(dialog.open).toBe(false);
    });

    it("opens from a link to a tab, and goes back to the view when closed", async () => {
        await go_to("#inbox");
        const {app, dialog} = render_overlay();
        const overlay = info_overlay(app.state);
        await go_to("#message-formatting");
        expect(dialog.open).toBe(true);
        expect(overlay.tab()).toBe("message-formatting");
        await go_to("#search-operators");
        expect(overlay.tab()).toBe("search-filters");

        dialog.querySelector<HTMLButtonElement>(".info-overlay-close")!.click();
        flush();
        expect(dialog.open).toBe(false);
        expect(window.location.hash).toBe("#inbox");

        // The browser's Back button closes it too.
        await go_to("#keyboard-shortcuts");
        expect(dialog.open).toBe(true);
        await go_to("#recent");
        expect(dialog.open).toBe(false);
        expect(window.location.hash).toBe("#recent");
    });

    it("prints the current tab with Ctrl+P", () => {
        const {app, dialog} = render_overlay();
        info_overlay(app.state).open("search-filters");
        flush();
        let printed: Element | null = null;
        const print = vi.spyOn(window, "print").mockImplementation(() => {
            printed = document.querySelector("#zulip-print-container");
        });

        const event = new KeyboardEvent("keydown", {
            key: "p",
            code: "KeyP",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        });
        dialog.querySelector(".info-overlay-body")!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(print).toHaveBeenCalledOnce();
        expect(printed!.querySelector(".zulip-print-title")?.textContent).toBe("Search filters");
        expect(printed!.querySelector(":scope .zulip-print-body .search-filters")).not.toBeNull();

        // The container goes once printing is done.
        window.dispatchEvent(new Event("afterprint"));
        expect(document.querySelector("#zulip-print-container")).toBeNull();
        print.mockRestore();
    });
});
