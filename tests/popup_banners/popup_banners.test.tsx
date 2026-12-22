import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import {PopupBanners, connection_error_label} from "../../src/popup_banners/popup_banners.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function banner(app: RenderedApp): HTMLElement | null {
    return app.container.querySelector<HTMLElement>(".popup-banner");
}

function visible_label(app: RenderedApp): string | null | undefined {
    return banner(app)?.querySelector(".popup-banner-label")?.textContent;
}

function advance(ms: number): void {
    vi.advanceTimersByTime(ms);
    flush();
}

describe("connection_error_label", () => {
    it("counts down only from a delay of five seconds", () => {
        expect(connection_error_label(4, 4)).toBe(
            "Unable to connect to Zulip. Trying to reconnect soon…",
        );
        expect(connection_error_label(5, 1)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 1 second…",
        );
        expect(connection_error_label(5, 3)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 3 seconds…",
        );
    });
});

describe("PopupBanners", () => {
    it("shows nothing while connected", () => {
        rendered = render_with_app(() => <PopupBanners />);
        expect(banner(rendered)).toBeNull();
    });

    it("counts down to the next try, and closes once connected", () => {
        rendered = render_with_app(() => <PopupBanners />);
        rendered.connection.set_status({kind: "failing", retry_delay_seconds: 8});
        flush();
        const shown = banner(rendered)!;
        expect(shown.getAttribute("role")).toBe("alert");
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 8 seconds…",
        );
        // Screen readers get a label that does not change each second.
        expect(shown.querySelector(".popup-banner-screen-reader-label")!.textContent).toBe(
            "Unable to connect to Zulip. Trying to reconnect soon…",
        );
        const button = shown.querySelector<HTMLButtonElement>(".popup-banner-button")!;
        expect(button.textContent).toBe("Try now");
        advance(6000);
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 2 seconds…",
        );
        expect(button.getAttribute("aria-busy")).toBe("false");
        advance(1000);
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 1 second…",
        );
        expect(button.classList.contains("popup-banner-button-trying")).toBe(true);
        expect(button.getAttribute("aria-busy")).toBe("true");
        // The countdown stops at one second.
        advance(5000);
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 1 second…",
        );

        // The next failure starts the countdown again.
        rendered.connection.set_status({kind: "failing", retry_delay_seconds: 8});
        flush();
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect in 8 seconds…",
        );
        expect(button.getAttribute("aria-busy")).toBe("false");

        rendered.connection.set_status({kind: "connected"});
        flush();
        expect(banner(rendered)).toBeNull();
    });

    it("tries again now on Try now", () => {
        rendered = render_with_app(() => <PopupBanners />);
        rendered.connection.set_status({kind: "failing", retry_delay_seconds: 45});
        flush();
        const button = banner(rendered)!.querySelector<HTMLButtonElement>(".popup-banner-button")!;
        button.click();
        flush();
        expect(rendered.connection.retries).toBe(1);
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect soon…",
        );
        expect(button.getAttribute("aria-busy")).toBe("true");
    });

    it("hides the banner until the next failure when closed", () => {
        rendered = render_with_app(() => <PopupBanners />);
        rendered.connection.set_status({kind: "failing", retry_delay_seconds: 2});
        flush();
        expect(visible_label(rendered)).toBe(
            "Unable to connect to Zulip. Trying to reconnect soon…",
        );
        const close = banner(rendered)!.querySelector<HTMLButtonElement>(".popup-banner-close")!;
        expect(close.getAttribute("aria-label")).toBe("Close");
        close.click();
        flush();
        expect(banner(rendered)).toBeNull();
        rendered.connection.set_status({kind: "failing", retry_delay_seconds: 2});
        flush();
        expect(banner(rendered)).not.toBeNull();
    });

    it("shows that the client is reloading", () => {
        rendered = render_with_app(() => <PopupBanners />);
        rendered.connection.set_status({kind: "reloading"});
        flush();
        expect(banner(rendered)!.getAttribute("role")).toBe("status");
        expect(visible_label(rendered)).toBe("Reloading…");
        rendered.connection.set_status({kind: "reloading", is_update: true});
        flush();
        expect(visible_label(rendered)).toBe("The application has been updated; Reloading…");
    });

    it("reloads once the user is idle after a server upgrade", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        rendered = render_with_app(() => <PopupBanners />);
        const compose = compose_controller(rendered.state);
        rendered.connection.set_reload_pending(true);
        flush();
        advance(50_000);
        window.dispatchEvent(new Event("keydown"));
        advance(50_000);
        expect(rendered.connection.reloads).toBe(0);
        // Opening the compose box waits longer.
        compose.start({message_type: "channel", trigger: "compose_hotkey"}, undefined);
        flush();
        advance(6 * 60_000);
        expect(rendered.connection.reloads).toBe(0);
        advance(60_000);
        expect(rendered.connection.reloads).toBe(1);

        // A reload that is no longer pending stops waiting.
        rendered.connection.set_reload_pending(false);
        flush();
        rendered.connection.set_reload_pending(true);
        flush();
        rendered.connection.set_reload_pending(false);
        flush();
        advance(60 * 60_000);
        expect(rendered.connection.reloads).toBe(1);
    });
});
