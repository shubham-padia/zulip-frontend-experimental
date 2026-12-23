import {render} from "@solidjs/web";
import {afterEach, expect, it, vi} from "vitest";

import {reload_page} from "../src/leave_page.ts";
import {LoadingScreen} from "../src/loading_screen.tsx";

vi.mock("../src/leave_page.ts", () => ({leave_for_page: vi.fn(), reload_page: vi.fn()}));

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllGlobals();
});

function render_with(user_agent: string): HTMLElement {
    vi.stubGlobal("navigator", {userAgent: user_agent});
    const container = document.createElement("div");
    dispose = render(() => <LoadingScreen />, container);
    return container;
}

function messages(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".app-status-message")].map(
        (element) => element.textContent,
    );
}

const reload_hint = "If this message does not go away, try reloading the page.";

it("offers to reload the page", () => {
    const container = render_with(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    );
    expect(messages(container)).toEqual(["Loading…", reload_hint]);
    const click = new MouseEvent("click", {bubbles: true, cancelable: true});
    document.body.append(container);
    container.querySelector(":scope .app-loading-hint a")!.dispatchEvent(click);
    container.remove();
    expect(click.defaultPrevented).toBe(true);
    expect(reload_page).toHaveBeenCalledOnce();
});

it("says that a very old browser may be the reason", () => {
    const container = render_with(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.0.0 Safari/537.36",
    );
    expect(messages(container)[1]).toBe(
        "Because you're using an unsupported or very old browser, Zulip may not load.",
    );
});

it("says that a very old desktop app may be the reason", () => {
    const container = render_with("Mozilla/5.0 ZulipElectron/5.3.0 Chrome/80.0.0.0");
    expect(messages(container)[1]).toBe(
        "Because you're using a very old version of the desktop app, Zulip may not load. Download the latest version.",
    );
    expect(container.querySelector<HTMLAnchorElement>(":scope a")!.href).toBe(
        "https://zulip.com/apps/",
    );
});
