import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {set_created_channel_id} from "../../src/onboarding/first_channel.ts";
import {OnboardingDialogs} from "../../src/onboarding/onboarding_dialogs.tsx";
import type {AppState} from "../../src/state/types.ts";
import type {ViewKind} from "../../src/views/view_title.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp;

beforeEach(stub_dialog_api);
afterEach(() => {
    app.dispose();
});

function render(view: ViewKind | undefined, fields: Partial<AppState>): void {
    app = render_with_app(() => <OnboardingDialogs view={view} />, {
        state: make_app_state(fields),
    });
}

function title(): string | undefined {
    return document.querySelector("dialog h2")?.textContent;
}

function buttons(): HTMLButtonElement[] {
    return [...document.querySelectorAll<HTMLButtonElement>(":scope .dialog-footer button")];
}

function labels(): string[] {
    return buttons().map((button) => button.textContent);
}

function calls_after_click(label: string): unknown[] {
    buttons()
        .find((button) => button.textContent === label)!
        .click();
    flush();
    return app.actions.calls;
}

// Made anew for each test, since the app's store writes to it.
function tour_state(): Partial<AppState> {
    return {
        one_time_notices: {navigation_tour_video: true, intro_inbox_view_modal: true},
        navigation_tour_video_url: "https://example.com/tour.mp4",
    };
}

describe("the welcome video", () => {
    function play_to(time: number): void {
        const video = document.querySelector("video")!;
        Object.defineProperties(video, {
            currentTime: {value: time, configurable: true},
            duration: {value: 120, configurable: true},
        });
        video.dispatchEvent(new Event("timeupdate"));
        if (time === 120) {
            video.dispatchEvent(new Event("ended"));
        }
        flush();
    }

    it("comes first, and changes its buttons as it plays", () => {
        render("inbox", tour_state());
        expect(title()).toBe("Welcome to Zulip!");
        expect(document.querySelector("video")!.src).toBe("https://example.com/tour.mp4");
        expect(labels()).toEqual(["Watch later", "Skip video — I'm familiar with Zulip"]);
        play_to(31);
        expect(labels()).toEqual(["Watch later", "Skip the rest"]);
        play_to(120);
        expect(labels()).toEqual(["Let's go!"]);
        play_to(60);
        expect(labels()).toEqual(["Watch later", "Skip the rest"]);

        // Seen, here or in another window.
        app.update((draft) => {
            Reflect.deleteProperty(draft.one_time_notices, "navigation_tour_video");
        });
        expect(title()).toBe("Welcome to your inbox!");
    });

    it("asks for a reminder only with Watch later", () => {
        render(undefined, tour_state());
        expect(calls_after_click("Watch later")).toEqual([
            ["mark_one_time_notice_as_read", "navigation_tour_video", 7200],
        ]);
    });

    it("is skipped without a reminder, but not by a click beside it", async () => {
        render(undefined, tour_state());
        document.querySelector("dialog")!.click();
        expect(app.actions.calls).toEqual([]);
        calls_after_click("Skip video — I'm familiar with Zulip");
        await vi.waitFor(() => {
            expect(app.actions.calls).toEqual([
                ["mark_one_time_notice_as_read", "navigation_tour_video", undefined],
            ]);
        });
    });

    it("does not show on a server without one", () => {
        render(undefined, {...tour_state(), navigation_tour_video_url: null});
        expect(title()).toBeUndefined();
    });
});

describe("the introduction of a view", () => {
    const unseen = (): Partial<AppState> => ({
        one_time_notices: {intro_inbox_view_modal: true, intro_recent_view_modal: true},
    });

    function items(): string[] {
        return [...document.querySelectorAll("dialog li")].map((item) => item.textContent);
    }

    it("explains Inbox, and that Esc returns to it as the home view", async () => {
        render("inbox", unseen());
        expect(title()).toBe("Welcome to your inbox!");
        expect(items()).toEqual([
            "Use the back button in your browser or desktop app.",
            "Click  Inbox in the left sidebar.",
            "Use Esc to go to your home view.",
        ]);
        app.update((draft) => {
            draft.user_settings.web_escape_navigates_to_home_view = false;
        });
        expect(items()).toHaveLength(2);
        calls_after_click("Got it");
        await vi.waitFor(() => {
            expect(app.actions.calls).toEqual([
                ["mark_one_time_notice_as_read", "intro_inbox_view_modal", undefined],
            ]);
        });
    });

    it("explains Recent conversations", () => {
        render("recent", unseen());
        expect(title()).toBe("Welcome to recent conversations!");
        expect(items()[1]).toBe("Click  Recent conversations in the left sidebar.");
    });

    it("does not show in other views, or once seen", () => {
        render("drafts", unseen());
        expect(title()).toBeUndefined();
        app.dispose();
        render("inbox", {});
        expect(title()).toBeUndefined();
    });
});

describe("the first channel created", () => {
    it("says how to go back to its settings, once", async () => {
        render(undefined, {one_time_notices: {first_stream_created_banner: true}});
        expect(title()).toBeUndefined();
        set_created_channel_id(9);
        flush();
        expect(title()).toBe("Channel created!");
        expect(document.querySelector("dialog li")!.textContent).toBe(
            "Click on  Denmark at the top of your Zulip window.",
        );
        calls_after_click("Continue");
        await vi.waitFor(() => {
            expect(app.actions.calls).toEqual([
                ["mark_one_time_notice_as_read", "first_stream_created_banner", undefined],
            ]);
        });
        app.update((draft) => {
            draft.one_time_notices = {};
        });
        expect(title()).toBeUndefined();
        set_created_channel_id(undefined);
        flush();
    });
});
