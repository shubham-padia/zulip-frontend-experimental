import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AboutZulipDialog} from "../../src/help/about_zulip.tsx";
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
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function render_about(
    settings_data: Record<string, unknown>,
    on_close = (): void => undefined,
): HTMLDialogElement {
    const state = make_app_state();
    state.settings_data = settings_data;
    rendered = render_with_app(() => <AboutZulipDialog on_close={on_close} />, {state});
    return rendered.container.querySelector<HTMLDialogElement>(".about-zulip")!;
}

function lines(dialog: HTMLElement): string[] {
    return [...dialog.querySelector(".about-zulip-server")!.querySelectorAll(":scope > *")].map(
        (line) => line.textContent,
    );
}

describe("AboutZulipDialog", () => {
    it("shows the server's version and feature level", () => {
        const dialog = render_about({zulip_version: "11.0", zulip_merge_base: "11.0"});
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector("h2")?.textContent).toBe("About Zulip");
        expect(lines(dialog)).toEqual(["Zulip Server", "Version 11.0", "API feature level 527"]);
        const link = dialog.querySelector<HTMLAnchorElement>("a")!;
        expect(link.href).toBe("https://github.com/zulip/zulip#readme");
        expect(link.target).toBe("_blank");
    });

    it("shows where a fork of Zulip forked from", () => {
        const dialog = render_about({
            zulip_version: "11.0-dev+git-12-gabcdef",
            zulip_merge_base: "11.0-dev+git-10-g012345",
        });
        expect(lines(dialog)).toContain("Forked from upstream at 11.0-dev+git-10-g012345");
    });

    it("copies the version", async () => {
        vi.useFakeTimers();
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const dialog = render_about({zulip_version: "11.0"});
        const button = dialog.querySelector<HTMLButtonElement>(".about-zulip-copy")!;
        expect(button.getAttribute("aria-label")).toBe("Copy version");
        button.click();
        await vi.advanceTimersByTimeAsync(0);
        flush();
        expect(write_text).toHaveBeenCalledWith("11.0");
        expect(button.getAttribute("aria-label")).toBe("Copied!");
        await vi.advanceTimersByTimeAsync(1500);
        flush();
        expect(button.getAttribute("aria-label")).toBe("Copy version");
    });

    it("closes with the close button and the backdrop", () => {
        const on_close = vi.fn();
        const dialog = render_about({zulip_version: "11.0"}, on_close);
        dialog.querySelector<HTMLButtonElement>(".info-overlay-close")!.click();
        expect(on_close).toHaveBeenCalledTimes(1);
        expect(dialog.open).toBe(false);

        dialog.showModal();
        dialog.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        expect(on_close).toHaveBeenCalledTimes(2);
    });
});
