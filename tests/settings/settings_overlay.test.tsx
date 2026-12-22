import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AppLayout} from "../../src/layout/app_layout.tsx";
import {settings_section_views} from "../../src/settings/section_views.tsx";
import {stub_media_queries} from "../fixtures/media_query.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// The views other streams build are replaced by stubs that show the
// narrow they get.
vi.mock("../../src/left_sidebar/left_sidebar.tsx", () => ({
    LeftSidebar: (props: {narrow: unknown}) => (
        <div class="stub-left-sidebar">{JSON.stringify(props.narrow ?? null)}</div>
    ),
}));
vi.mock("../../src/right_sidebar/right_sidebar.tsx", () => ({
    RightSidebar: (props: {
        narrow: unknown;
        filter_input_ref: (element: HTMLInputElement) => void;
    }) => (
        <div class="stub-right-sidebar">
            <input ref={props.filter_input_ref} />
            {JSON.stringify(props.narrow ?? null)}
        </div>
    ),
}));
vi.mock("../../src/message_feed/message_feed.tsx", () => ({
    MessageFeed: (props: {narrow: unknown}) => (
        <div class="stub-message-feed">{JSON.stringify(props.narrow)}</div>
    ),
}));
vi.mock("../../src/compose/compose_box.tsx", () => ({
    ComposeBox: (props: {narrow: unknown}) => (
        <div class="stub-compose-box">{JSON.stringify(props.narrow)}</div>
    ),
}));

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_media_queries(1440);
});

afterEach(async () => {
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    localStorage.clear();
    await next_task();
});

async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

// The overlay's code loads apart from the app's, which takes a while
// the first time.
async function settings_shown(): Promise<void> {
    await vi.waitFor(
        () => {
            flush();
            expect(document.querySelector(".settings-overlay")).not.toBeNull();
        },
        {timeout: 4000},
    );
}

async function render_at(hash: string): Promise<RenderedApp> {
    window.location.hash = hash;
    await next_task();
    rendered = render_with_app(() => <AppLayout />);
    if (!hash.startsWith("#narrow")) {
        await settings_shown();
    }
    return rendered;
}

async function go_to(hash: string): Promise<void> {
    window.location.hash = hash;
    await next_task();
    flush();
}

function text(container: HTMLElement, selector: string): string | null | undefined {
    return container.querySelector(selector)?.textContent;
}

function narrow_shown(container: HTMLElement, selector: string): unknown {
    const shown = text(container, selector);
    return shown === null || shown === undefined ? undefined : JSON.parse(shown);
}

describe("the settings overlay", () => {
    it("opens over the view the user was on, and closes back to it", async () => {
        const {container} = await render_at("#narrow/channel/10-Verona");
        await go_to("#settings/preferences");
        await settings_shown();
        const overlay = container.querySelector<HTMLElement>(".settings-overlay")!;
        expect(text(overlay, ".settings-header-title")).toBe("Personal settings / Preferences");
        expect(narrow_shown(container, ".stub-message-feed")).toEqual({
            kind: "channel",
            channel_id: 10,
        });
        expect(document.activeElement).toBe(overlay.querySelector(".settings-content"));
        const current = overlay.querySelector(".settings-nav-row-current")!;
        expect(current.textContent).toBe("Preferences");
        expect(current.getAttribute("aria-current")).toBe("page");

        await go_to("#settings/notifications");
        expect(container.querySelector(".settings-overlay")).toBe(overlay);
        expect(text(overlay, ".settings-header-section")).toBe(" / Notifications");

        overlay.querySelector<HTMLButtonElement>(".settings-close-button")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#narrow/channel/10-Verona");
        expect(container.querySelector(".settings-overlay")).toBeNull();
    });

    it("closes on Esc and on a click on the backdrop", async () => {
        const {container} = await render_at("#settings");
        // The home view, as nothing was open before.
        expect(text(container, ".narrow-title-name")).toBe("Inbox");
        container
            .querySelector(".settings-content")!
            .dispatchEvent(
                new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}),
            );
        await next_task();
        flush();
        expect(window.location.hash).toBe("");

        await go_to("#organization");
        const overlay = container.querySelector<HTMLElement>(".settings-overlay")!;
        overlay.querySelector<HTMLElement>(".settings-page")!.click();
        expect(window.location.hash).toBe("#organization");
        overlay.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("");
    });

    it("lists the tab's sections, and data exports only for administrators", async () => {
        const {container, update} = await render_at("#organization/users");
        const labels = (): string[] =>
            [...container.querySelectorAll(".settings-nav-row")].map((row) => row.textContent);
        expect(labels()).toContain("Users");
        expect(labels()).not.toContain("Profile");
        expect(labels()).not.toContain("Data exports");
        const tabs = [
            ...container.querySelectorAll<HTMLAnchorElement>(
                ":scope .settings-tabs .segmented-tab",
            ),
        ];
        expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("href")])).toEqual([
            ["Personal", "#settings/profile"],
            ["Organization", "#organization/organization-profile"],
        ]);
        expect(tabs[1]!.getAttribute("aria-current")).toBe("page");

        update((draft) => {
            draft.users[draft.current_user_id]!.role = 200;
        });
        expect(labels()).toContain("Data exports");
    });

    it("links a section with tabs at the tab last shown", async () => {
        const {container} = await render_at("#organization/users");
        const users_link = (): string | null | undefined =>
            [...container.querySelectorAll(".settings-nav-row")]
                .find((row) => row.textContent === "Users")
                ?.getAttribute("href");
        const bots_link = (): string | null | undefined =>
            [...container.querySelectorAll(".settings-nav-row")]
                .find((row) => row.textContent === "Bots")
                ?.getAttribute("href");
        expect(users_link()).toBe("#organization/users/active");
        expect(bots_link()).toBe("#organization/bots/all-bots");

        await go_to("#organization/users/deactivated");
        await go_to("#organization/bots/your-bots");
        expect(text(container, ".settings-header-section")).toBe(" / Bots");
        expect(users_link()).toBe("#organization/users/deactivated");
        expect(bots_link()).toBe("#organization/bots/your-bots");

        await go_to("#settings/profile");
        expect(bots_link()).toBe("#settings/bots/your-bots");
    });

    it("shows a placeholder for a section without a view", async () => {
        // Every section has a view now, so this removes one.
        const key = "organization/data-exports-admin";
        const view = settings_section_views[key];
        settings_section_views[key] = undefined;
        try {
            const {container} = await render_at(`#${key}`);
            expect(text(container, ".settings-placeholder")).toBe(
                "This section is not available yet.",
            );
        } finally {
            settings_section_views[key] = view;
        }
    });
});
