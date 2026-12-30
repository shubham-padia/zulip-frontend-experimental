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
        expect(text(overlay, ".settings-header-title")).toBe("Preferences");
        expect(narrow_shown(container, ".stub-message-feed")).toEqual({
            kind: "channel",
            channel_id: 10,
        });
        const current = overlay.querySelector(".settings-nav-row-current")!;
        expect(document.activeElement).toBe(current);
        expect(current.textContent).toBe("Preferences");
        expect(current.getAttribute("aria-current")).toBe("page");

        await go_to("#settings/notifications");
        expect(container.querySelector(".settings-overlay")).toBe(overlay);
        expect(text(overlay, ".settings-header-title")).toBe("Notifications");

        overlay.querySelector<HTMLButtonElement>(".settings-close-button")!.click();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/10-Verona");
        });
        flush();
        expect(container.querySelector(".settings-overlay")).toBeNull();
    });

    it("closes on Esc and on a click on the backdrop", async () => {
        render_with_app(() => <AppLayout />).dispose();
        const {container} = await render_at("#settings");
        // The home view, as nothing was open before.
        expect(text(container, "h1")).toBe("Inbox");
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
        expect(window.location.hash).toBe("#organization/organization-profile");
        overlay.click();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("");
        });
    });

    it("goes back to the list from a section on a phone", async () => {
        stub_media_queries(390);
        const {container} = await render_at("#settings");
        expect(container.querySelector(".settings-page-nav-only")).not.toBeNull();
        expect(container.querySelector(".settings-back-button")).toBeNull();
        expect(text(container, ".settings-header-title")).toBe("Settings");
        expect(container.querySelector(".settings-nav-arrow")).not.toBeNull();

        await go_to("#settings/profile");
        const back = container.querySelector<HTMLAnchorElement>(".settings-back-button")!;
        expect(back.getAttribute("href")).toBe("#settings");
    });

    it("lists the tab's sections, and data exports only for administrators", async () => {
        const {container, update} = await render_at("#organization/users");
        const labels = (): string[] =>
            [...container.querySelectorAll(".settings-nav-row")].map((row) => row.textContent);
        expect(labels()).toContain("Users");
        expect(labels()).not.toContain("Profile");
        expect(labels()).not.toContain("Data exports");
        const tabs = [
            ...container.querySelectorAll<HTMLAnchorElement>(":scope .settings-tabs .line-tab"),
        ];
        expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("href")])).toEqual([
            ["Personal", "#settings/profile"],
            ["Organization", "#organization/users/active"],
        ]);
        expect(tabs[1]!.getAttribute("aria-current")).toBe("page");

        update((draft) => {
            draft.users[draft.current_user_id]!.role = 200;
        });
        expect(labels()).toContain("Data exports");
    });

    it("tells which sections the user cannot change, with a lock", async () => {
        const {container, update} = await render_at("#organization/users");
        const set_role = (role: number): void => {
            update((draft) => {
                draft.users[draft.current_user_id]!.role = role;
            });
        };
        const lock_of = (label: string): string | null | undefined =>
            [...container.querySelectorAll(".settings-nav-row")]
                .find((row) => row.textContent === label)
                ?.querySelector(".settings-nav-lock")
                ?.getAttribute("aria-label");
        expect(lock_of("Organization profile")).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(lock_of("Custom emoji")).toBe("You do not have permission to add custom emoji.");
        expect(lock_of("Bots")).toBe("You do not have permission to create or manage bots.");
        set_role(200);
        expect(lock_of("Organization profile")).toBeUndefined();
        expect(lock_of("Bots")).toBeUndefined();
        expect(lock_of("Authentication methods")).toBe(
            "Only organization owners can edit these settings.",
        );
        set_role(100);
        expect(lock_of("Authentication methods")).toBeUndefined();
        update((draft) => {
            draft.settings_data["realm_can_create_bots_group"] = 15;
            draft.settings_data["realm_can_add_custom_emoji_group"] = 15;
        });
        set_role(400);
        expect(lock_of("Bots")).toBeUndefined();
        expect(lock_of("Custom emoji")).toBeUndefined();
    });

    it("shows members the organization's less used sections on asking", async () => {
        const {container, update} = await render_at("#organization/organization-profile");
        const labels = (): string[] =>
            [...container.querySelectorAll("a.settings-nav-row")].map((row) => row.textContent);
        const more_button = (): HTMLButtonElement | null =>
            container.querySelector<HTMLButtonElement>(".settings-nav-more-button");
        expect(labels()).toEqual([
            "Organization profile",
            "Custom emoji",
            "Linkifiers",
            "Code playgrounds",
            "Users",
            "Bots",
        ]);
        expect(more_button()!.textContent).toBe("Show more");
        more_button()!.click();
        flush();
        expect(labels()).toContain("Default channels");
        expect(more_button()!.textContent).toBe("Show fewer");

        // Hiding the section that shows goes to the first one.
        await go_to("#organization/auth-methods");
        more_button()!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#organization/organization-profile");
        expect(labels()).not.toContain("Default channels");

        // They stay listed when the settings open again.
        more_button()!.click();
        flush();
        await go_to("#inbox");
        expect(document.querySelector(".settings-overlay")).toBeNull();
        await go_to("#organization/organization-profile");
        await settings_shown();
        expect(labels()).toContain("Default channels");
        more_button()!.click();
        flush();
        expect(labels()).not.toContain("Default channels");

        // A link to such a section lists them.
        await go_to("#organization/auth-methods");
        expect(labels()).toContain("Default channels");

        update((draft) => {
            Object.assign(draft.users[draft.current_user_id]!, {role: 600, is_guest: true});
        });
        expect(labels()).not.toContain("Default channels");
        expect(labels()).not.toContain("Users");
        update((draft) => {
            Object.assign(draft.users[draft.current_user_id]!, {role: 200, is_guest: false});
        });
        expect(more_button()).toBeNull();
        expect(labels()).toContain("Default channels");
        expect(labels()).toContain("Custom profile fields");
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
        expect(text(container, ".settings-header-title")).toBe("Bots");
        expect(users_link()).toBe("#organization/users/deactivated");
        expect(bots_link()).toBe("#organization/bots/your-bots");

        await go_to("#settings/profile");
        expect(bots_link()).toBe("#settings/bots/your-bots");
    });

    it("goes through the sections with the keyboard", async () => {
        const {container} = await render_at("#settings/profile");
        const press = async (key: string): Promise<void> => {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
            );
            // The link's address changes in one task, and what the app
            // shows for it in the next.
            await next_task();
            await next_task();
            flush();
        };
        await press("ArrowUp");
        expect(window.location.hash).toBe("#settings/profile");
        await press("ArrowDown");
        expect(window.location.hash).toBe("#settings/account-and-privacy");
        await press("j");
        expect(text(container, ".settings-header-title")).toBe("Preferences");
        await press("k");
        expect(document.activeElement!.textContent).toBe("Account & privacy");
        await press("ArrowRight");
        expect(window.location.hash).toBe("#organization/organization-profile");
        expect(document.activeElement!.textContent).toContain("Organization profile");
        await press("h");
        expect(window.location.hash).toBe("#settings/account-and-privacy");
        await press("Enter");
        expect(container.querySelector(".settings-content")!.contains(document.activeElement)).toBe(
            true,
        );
    });

    it("opens again at the section last shown", async () => {
        const {container} = await render_at("#settings/preferences");
        await go_to("#organization/bots/your-bots");
        const tab_links = [
            ...container.querySelectorAll<HTMLAnchorElement>(":scope .settings-tabs .line-tab"),
        ];
        expect(tab_links.map((tab) => tab.getAttribute("href"))).toEqual([
            "#settings/preferences",
            "#organization/bots/your-bots",
        ]);
        await go_to("#narrow/channel/10-Verona");
        expect(container.querySelector(".settings-overlay")).toBeNull();
        await go_to("#organization");
        await settings_shown();
        await next_task();
        flush();
        expect(text(container, ".settings-header-title")).toBe("Bots");
        expect(window.location.hash).toBe("#organization/bots/your-bots");
    });

    it("shows another section in place of one the user may not see", async () => {
        const {container, update} = await render_at("#settings/uploaded-files");
        expect(text(container, ".settings-header-title")).toBe("Uploaded files");
        update((draft) => {
            draft.realm.max_file_upload_size_mib = 0;
        });
        await next_task();
        flush();
        expect(text(container, ".settings-header-title")).toBe("Profile");
        expect(window.location.hash).toBe("#settings/profile");
    });

    it("shows a placeholder for a section without a view", async () => {
        // Every section has a view now, so this removes one.
        const key = "organization/auth-methods";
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
