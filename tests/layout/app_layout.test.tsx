import {createSignal, flush, onCleanup} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AppLayout} from "../../src/layout/app_layout.tsx";
import {
    is_open_beside_inbox,
    link_beside_inbox,
    open_beside_inbox,
} from "../../src/routing/beside_inbox.ts";
import {add_unread, remove_unread} from "../../src/state/unread.ts";
import {SIDEBARS_STORAGE_KEY} from "../../src/storage/sidebar_storage.ts";
import {make_scheduled_message} from "../fixtures/example_message.ts";
import {set_window_width, stub_media_queries} from "../fixtures/media_query.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// The views other streams build are replaced by stubs that show the
// narrow they get.
vi.mock("../../src/left_sidebar/left_sidebar.tsx", () => ({
    LeftSidebar: (props: {narrow: unknown; marks_current_view: boolean}) => (
        <div
            class="stub-left-sidebar"
            data-marks-current-view={props.marks_current_view ? "true" : "false"}
        >
            <input class="left-sidebar-filter-input" />
            {JSON.stringify(props.narrow ?? null)}
        </div>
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
const [message_feed_error, set_message_feed_error] = createSignal<Error>();
vi.mock("../../src/message_feed/message_feed.tsx", () => ({
    MessageFeed(props: {narrow: unknown}) {
        const content = (): string => {
            const error = message_feed_error();
            if (error !== undefined) {
                throw error;
            }
            return JSON.stringify(props.narrow);
        };
        return <div class="stub-message-feed">{content()}</div>;
    },
}));
vi.mock("../../src/layout/overlay_layer.tsx", () => ({
    OverlayLayer: () => <div class="stub-overlay-layer" />,
}));
vi.mock("../../src/inbox/inbox_ui.tsx", () => ({
    InboxView: (props: {opens_beside: boolean}) => (
        <div class="stub-inbox" data-opens-beside={props.opens_beside ? "true" : "false"} />
    ),
}));
const [recent_view_error, set_recent_view_error] = createSignal<Error>();
const recent_view_cleanup = vi.fn();
vi.mock("../../src/recent_view/recent_view_ui.tsx", () => ({
    RecentView() {
        onCleanup(recent_view_cleanup);
        const content = (): string => {
            const error = recent_view_error();
            if (error !== undefined) {
                throw error;
            }
            return "Recent";
        };
        return <div class="stub-recent-view">{content()}</div>;
    },
}));
vi.mock("../../src/drafts/drafts_view.tsx", () => ({
    DraftsView: (props: {previous_narrow: unknown}) => (
        <div class="stub-drafts-view">{JSON.stringify(props.previous_narrow ?? null)}</div>
    ),
}));
vi.mock("../../src/reminders/reminders_view.tsx", () => ({
    RemindersView: () => <div class="stub-reminders" />,
}));
vi.mock("../../src/scheduled_messages/scheduled_messages_view.tsx", () => ({
    ScheduledMessagesView: () => <div class="stub-scheduled-messages" />,
}));
vi.mock("../../src/compose/compose_box.tsx", () => ({
    ComposeBox: (props: {narrow: unknown; start_narrow?: unknown}) => (
        <div class="stub-compose-box">{JSON.stringify(props.narrow ?? props.start_narrow)}</div>
    ),
}));

let rendered: RenderedApp | undefined;

// A phone's width, where both sidebars are overlays, unless a test
// widens the window.
beforeEach(() => {
    stub_media_queries(480);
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

async function render_at(hash: string): Promise<RenderedApp> {
    window.location.hash = hash;
    await next_task();
    rendered = render_with_app(() => <AppLayout />);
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

describe("AppLayout", () => {
    it("shows the combined feed", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("#feed");
        expect(document.title).toBe("Combined feed - Zulip Dev - Zulip");
        for (const selector of [
            ".stub-left-sidebar",
            ".stub-message-feed",
            ".stub-compose-box",
            ".stub-right-sidebar",
        ]) {
            expect(narrow_shown(container, selector)).toEqual({kind: "combined_feed"});
        }
        // The compose box sits below the view, not in it.
        const compose = container.querySelector(".stub-compose-box")!;
        expect(compose.closest(".message-sheet")).toBeNull();
        expect(compose.closest(".compose-area")?.previousElementSibling?.className).toBe(
            "message-sheet",
        );
    });

    it("loads the overlays once the first messages have loaded", async () => {
        const {container, update} = await render_at("#feed");
        const overlays = (): Element | null => container.querySelector(".stub-overlay-layer");
        const narrow_messages = {
            message_ids: [],
            found_oldest: true,
            found_newest: true,
            loading: true,
            failed: false,
        };
        update((draft) => {
            draft.narrows["combined_feed"] = narrow_messages;
        });
        await next_task();
        expect(overlays()).toBeNull();
        update((draft) => {
            draft.narrows["combined_feed"]!.loading = false;
        });
        await vi.waitFor(() => {
            flush();
            expect(overlays()).not.toBeNull();
        });
    });

    it("loads the overlays at once for a settings link", async () => {
        const {container} = await render_at("#settings/profile");
        await vi.waitFor(
            () => {
                flush();
                expect(container.querySelector(".stub-overlay-layer")).not.toBeNull();
            },
            {timeout: 500},
        );
    });

    it("follows hash changes", async () => {
        const {container} = await render_at("");
        await go_to("#narrow/channel/10-Verona");
        expect(document.title).toBe("#Verona - Zulip Dev - Zulip");
        expect(narrow_shown(container, ".stub-compose-box")).toEqual({
            kind: "channel",
            channel_id: 10,
        });
    });

    it("titles the topics of a channel that does not exist", async () => {
        const {container} = await render_at("#topics/channel/404-secret");
        expect(document.title).toBe("Unknown channel - Zulip Dev - Zulip");
        expect(container.querySelector(".narrow-title-name")?.textContent).toBe("Unknown channel");
    });

    it("titles the tab by the narrow, until it goes away", async () => {
        document.title = "Zulip";
        const {dispose} = await render_at("#narrow/channel/9-Denmark/topic/lunch");
        expect(document.title).toBe("#Denmark > lunch - Zulip Dev - Zulip");
        await go_to("#narrow/unknown/8");
        expect(document.title).toBe("Zulip Dev - Zulip");
        dispose();
        rendered = undefined;
        expect(document.title).toBe("Zulip");
    });

    it("counts unread messages in the tab's title as they change", async () => {
        const {update} = await render_at("#narrow/channel/10-Verona");
        expect(document.title).toBe("#Verona - Zulip Dev - Zulip");
        update((draft) => {
            add_unread(draft, 1, {stream_id: 9, topic: "lunch"});
        });
        expect(document.title).toBe("(1) #Verona - Zulip Dev - Zulip");
        update((draft) => {
            remove_unread(draft, 1);
        });
        expect(document.title).toBe("#Verona - Zulip Dev - Zulip");
    });

    it("shows Inbox and Recent conversations on the message sheet", async () => {
        const {container, update} = await render_at("#inbox");
        const inbox = container.querySelector<HTMLElement>(":scope .message-sheet > .stub-inbox")!;
        expect(inbox.dataset["opensBeside"]).toBe("false");
        expect(text(container, ".narrow-title-name")).toBe("Inbox");
        expect(text(container, ".narrow-title-description")).toBe(
            "Overview of your conversations with unread messages.",
        );
        expect(document.title).toBe("Inbox - Zulip Dev - Zulip");
        update((draft) => {
            add_unread(draft, 1, {stream_id: 9, topic: "lunch"});
        });
        expect(document.title).toBe("(1) Inbox - Zulip Dev - Zulip");
        expect(narrow_shown(container, ".stub-left-sidebar")).toBeNull();

        await go_to("#recent");
        expect(container.querySelector(".stub-inbox")).toBeNull();
        expect(container.querySelector(":scope .message-sheet > .stub-recent-view")).not.toBeNull();
        expect(text(container, ".narrow-title-name")).toBe("Recent conversations");
        expect(text(container, ".narrow-title-description")).toBe(
            "Overview of ongoing conversations.",
        );
        expect(document.title).toBe("(1) Recent conversations - Zulip Dev - Zulip");
    });

    it("shows the drafts on the message sheet, with the narrow before them", async () => {
        const {container} = await render_at("#narrow/channel/9-Denmark");
        await go_to("#drafts");
        expect(text(container, ":scope .message-sheet > .stub-drafts-view")).toBe(
            JSON.stringify({kind: "channel", channel_id: 9}),
        );
        expect(text(container, ".narrow-title-name")).toBe("Drafts");
        expect(text(container, ".narrow-title-description")).toBe(
            "Messages you started but have not sent yet.",
        );
        expect(document.title).toBe("Drafts - Zulip Dev - Zulip");
    });

    it("has a compose box in a channel's list of topics, for that channel", async () => {
        const {container} = await render_at("#topics/channel/9-Denmark");
        expect(narrow_shown(container, ".stub-compose-box")).toEqual({
            kind: "channel",
            channel_id: 9,
        });
    });

    it("shows Scheduled messages on the message sheet", async () => {
        const {container} = await render_at("#scheduled");
        expect(
            container.querySelector(":scope .message-sheet > .stub-scheduled-messages"),
        ).not.toBeNull();
        expect(text(container, ".narrow-title-name")).toBe("Scheduled messages");
        expect(
            container.querySelector(":scope .narrow-title-icon .zulip-icon-calendar-days"),
        ).not.toBeNull();
        expect(text(container, ".narrow-title-description")).toBe(
            "Messages that will be sent at the time you chose.",
        );
        expect(document.title).toBe("Scheduled messages - Zulip Dev - Zulip");
    });

    it("shows Reminders on the message sheet, except from an older server", async () => {
        const {container, update} = await render_at("#reminders");
        expect(container.querySelector(":scope .message-sheet > .stub-reminders")).not.toBeNull();
        expect(text(container, ".narrow-title-name")).toBe("Reminders");
        expect(
            container.querySelector(":scope .narrow-title-icon .zulip-icon-alarm-clock"),
        ).not.toBeNull();
        expect(text(container, ".narrow-title-description")).toBe(
            "Messages you will be reminded of.",
        );
        expect(document.title).toBe("Reminders - Zulip Dev - Zulip");
        update((draft) => {
            draft.realm.zulip_feature_level = 398;
        });
        expect(container.querySelector(".stub-reminders")).toBeNull();
        expect(text(container, ".narrow-title-name")).toBe("Inbox");
    });

    it("notes a conversation's scheduled messages above the compose box", async () => {
        const {container, update} = await render_at("#narrow/channel/9-Denmark/topic/lunch");
        expect(container.querySelector(".scheduled-messages-indicator")).toBeNull();
        update((draft) => {
            draft.scheduled_messages[70] = make_scheduled_message({scheduled_message_id: 70});
        });
        expect(
            container.querySelector(":scope .compose-area > .scheduled-messages-indicator")
                ?.textContent,
        ).toBe("You have 1 scheduled message for this conversation.");
    });

    it("has a compose box in Inbox, Recent conversations and the unsent messages", async () => {
        const {container} = await render_at("#inbox");
        const compose_box = (): Element | null => {
            flush();
            return container.querySelector(":scope .compose-area > .stub-compose-box");
        };
        // A view that is not a narrow composes with no narrow.
        expect(compose_box()?.textContent).toBe("");
        await go_to("#recent");
        expect(compose_box()?.textContent).toBe("");
        await go_to("#drafts");
        expect(compose_box()?.textContent).toBe("");
        set_window_width(1024);
        expect(compose_box()).not.toBeNull();
        await go_to("#inbox");
        expect(compose_box()).not.toBeNull();
        await go_to("#recent");
        expect(compose_box()).not.toBeNull();
        set_window_width(1920);
        expect(compose_box()).not.toBeNull();
        for (const hash of ["#scheduled", "#reminders"]) {
            await go_to(hash);
            expect(compose_box()?.textContent).toBe("");
        }
    });

    it("keeps the same compose box when going to another view", async () => {
        const {container} = await render_at("#feed");
        const box = container.querySelector(".stub-compose-box");
        expect(box).not.toBeNull();
        for (const hash of ["#inbox", "#recent", "#feed"]) {
            await go_to(hash);
            expect(container.querySelector(".stub-compose-box")).toBe(box);
        }
    });

    it("shows the view of a channel that cannot be found, not an invalid link", async () => {
        const {container} = await render_at("#topics/channel/999999");
        expect(container.querySelector("h1.error-page-title")).toBeNull();
        expect(text(container, ".error-page-title")).toBe(
            "This channel doesn't exist, or you are not allowed to view it.",
        );
    });

    it("keeps the rest of the app when a view breaks", async () => {
        stub_media_queries(1440);
        const report_error = vi.fn();
        vi.stubGlobal("reportError", report_error);
        const {container} = await render_at("#recent");
        const error = new Error("Broken");
        set_recent_view_error(error);
        flush();
        expect(text(container, "[role=alert] .error-page-title")).toBe(
            "An unknown error occurred.",
        );
        expect(report_error).toHaveBeenCalledExactlyOnceWith(error);
        expect(container.querySelector(".stub-recent-view")).toBeNull();
        // Its hotkeys and timers go with it.
        expect(recent_view_cleanup).toHaveBeenCalled();

        await go_to("#feed");
        expect(narrow_shown(container, ".stub-message-feed")).toEqual({kind: "combined_feed"});
        await go_to("#recent");
        expect(container.querySelector(".error-page")).not.toBeNull();
        await go_to("#inbox");
        expect(container.querySelector(".error-page")).toBeNull();
        expect(container.querySelector(".stub-inbox")).not.toBeNull();

        await go_to("#recent");
        const retry = container.querySelector<HTMLButtonElement>(
            ":scope .error-page-buttons button",
        )!;
        const next_error = new Error("Broken in another way");
        set_recent_view_error(next_error);
        report_error.mockClear();
        retry.click();
        flush();
        expect(container.querySelector(".error-page")).not.toBeNull();
        expect(report_error).toHaveBeenCalledExactlyOnceWith(next_error);
        set_recent_view_error(undefined);
        container.querySelector<HTMLButtonElement>(":scope .error-page-buttons button")!.click();
        flush();
        expect(text(container, ".stub-recent-view")).toBe("Recent");
        expect(container.querySelector(".error-page")).toBeNull();
    });

    it("tries a broken conversation again at another message of it", async () => {
        stub_media_queries(1440);
        vi.stubGlobal("reportError", vi.fn());
        const {container} = await render_at("#narrow/channel/9-design/topic/lunch/near/5");
        set_message_feed_error(new Error("Broken"));
        flush();
        // The conversation's own title is gone with it.
        expect(text(container, "h1.error-page-title")).toBe("An unknown error occurred.");
        expect(container.querySelector(".stub-compose-box")).not.toBeNull();

        set_message_feed_error(undefined);
        await go_to("#narrow/channel/9-design/topic/lunch/near/9");
        expect(container.querySelector(".error-page")).toBeNull();
        expect(narrow_shown(container, ".stub-message-feed")).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
        });
    });

    it("says when a link is not valid", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("#narrow/unknown/8");
        expect(text(container, "h1.error-page-title")).toBe("Invalid URL");
        const link = container.querySelector<HTMLAnchorElement>(":scope .error-page a")!;
        expect(link.textContent).toBe("Go to combined feed");
        expect(link.getAttribute("href")).toBe("#feed");
        expect(container.querySelector(".stub-message-feed")).toBeNull();
        expect(container.querySelector(".stub-compose-box")).toBeNull();
        expect(container.querySelector(".narrow-title")).toBeNull();
        expect(narrow_shown(container, ".stub-left-sidebar")).toBeNull();
        expect(narrow_shown(container, ".stub-right-sidebar")).toBeNull();

        await go_to("#feed");
        expect(document.title).toBe("Combined feed - Zulip Dev - Zulip");
    });

    it("shows the left sidebar as the screen of a phone's Channels tab", async () => {
        const {container} = await render_at("#inbox");
        const tab = container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!;
        const column = container.querySelector(".app-left-column")!;
        expect(tab.getAttribute("aria-controls")).toBe(column.id);
        const title = (): string | null | undefined => {
            flush();
            return container.querySelector(".phone-bar-large-title")?.textContent;
        };
        const is_open = (): boolean => {
            flush();
            return column.classList.contains("app-left-column-open");
        };
        expect(title()).toBe("Inbox");
        expect(tab.getAttribute("aria-expanded")).toBe("false");

        tab.click();
        expect(is_open()).toBe(true);
        expect(title()).toBe("Channels");
        expect(tab.getAttribute("aria-expanded")).toBe("true");
        // The view under the list is not the one on the screen.
        expect(column.querySelector("[data-marks-current-view='false']")).not.toBeNull();
        const escape = new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
        });
        document.dispatchEvent(escape);
        expect(is_open()).toBe(false);
        // The compose box leaves this Esc alone.
        expect(escape.defaultPrevented).toBe(true);

        tab.click();
        expect(is_open()).toBe(true);
        container.querySelector<HTMLElement>(".phone-tab[href='#inbox']")!.click();
        // jsdom follows the link in a task of its own.
        await next_task();
        expect(is_open()).toBe(false);

        tab.click();
        expect(is_open()).toBe(true);
        await go_to("#narrow/channel/9-Denmark");
        expect(is_open()).toBe(false);
        expect(title()).toBeUndefined();
        expect(container.querySelector(".phone-tabs-hidden")).not.toBeNull();
        expect(container.querySelector(".phone-bar-name")!.textContent).toBe("Denmark");
        // The name opens the channel's menu, and says so.
        const name_button = container.querySelector<HTMLElement>(".phone-bar-title-button")!;
        expect(name_button.getAttribute("aria-expanded")).toBe("false");
        name_button.click();
        flush();
        expect(name_button.getAttribute("aria-expanded")).toBe("true");
        name_button.click();
        flush();
    });

    it("does not name a phone's screen after the topic of an unknown channel", async () => {
        const {container} = await render_at("#narrow/channel/999-x/topic/secret");
        flush();
        expect(container.querySelector(".phone-bar-name")!.textContent).toBe("Unknown channel");
    });

    it("offers settings in a conversation's menu on phones, but not to a spectator", async () => {
        const {container, update} = await render_at("#narrow/channel/9-Denmark");
        const items = (): string[] => {
            flush();
            return [...container.querySelectorAll(":scope .phone-bar-menu .navbar-menu-item")].map(
                (item) => item.textContent,
            );
        };
        expect(items()).toEqual(["Channel actions", "Users", "Settings"]);
        update((draft) => {
            draft.is_spectator = true;
        });
        expect(items()).toEqual(["Channel actions"]);
    });

    it("names the list of a phone's Channels tab, and what its button adds", async () => {
        const {container} = await render_at("#inbox");
        const title = (): string | null | undefined => {
            flush();
            return container.querySelector(".phone-bar-large-title")?.textContent;
        };
        container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!.click();
        expect(title()).toBe("Channels");
        const items = (): string[] =>
            [...container.querySelectorAll(":scope .phone-bar-menu .navbar-menu-item")].map(
                (item) => item.textContent,
            );
        expect(items()).toEqual(["New message", "New direct message", "Browse channels"]);
        container
            .querySelectorAll<HTMLButtonElement>(":scope .phone-channels [role=tab]")[1]!
            .click();
        expect(title()).toBe("Direct messages");
        // Remembered for the next time.
        rendered!.dispose();
        const again = await render_at("#inbox");
        again.container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!.click();
        flush();
        expect(again.container.querySelector(".phone-bar-large-title")!.textContent).toBe(
            "Direct messages",
        );
    });

    it("shows the page of a phone's You tab, and leaves it", async () => {
        const {container} = await render_at("#inbox");
        const tab = [...container.querySelectorAll<HTMLButtonElement>(".phone-tab")].at(-1)!;
        const page = container.querySelector<HTMLElement>(".phone-you")!;
        expect(tab.getAttribute("aria-controls")).toBe(page.id);
        const is_open = (): boolean => {
            flush();
            return page.classList.contains("phone-you-open");
        };
        expect(is_open()).toBe(false);
        expect(page.childElementCount).toBe(0);

        tab.click();
        expect(is_open()).toBe(true);
        expect(tab.getAttribute("aria-expanded")).toBe("true");
        expect(document.activeElement).toBe(page);
        expect(container.querySelector(".phone-bar-large-title")!.textContent).toBe("You");
        expect(container.querySelector(":scope .phone-bar [aria-label='Users']")).toBeNull();
        expect(container.querySelector(":scope .phone-bar [aria-label='New message']")).toBeNull();

        document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        expect(is_open()).toBe(false);
        expect(document.activeElement).toBe(tab);

        tab.click();
        expect(is_open()).toBe(true);
        await go_to("#narrow/channel/9-Denmark");
        expect(is_open()).toBe(false);
    });

    it("shows a search in place of a phone's title", async () => {
        const {container} = await render_at("#narrow/search/lunch");
        const shows_search = (): boolean => {
            flush();
            return container.querySelector(".phone-bar-with-search") !== null;
        };
        expect(shows_search()).toBe(true);
        expect(container.querySelector(".search-box-text")!.textContent).toBe("lunch");
        await go_to("#narrow/channel/9-Denmark");
        expect(shows_search()).toBe(false);
        await go_to("#narrow/is/unread");
        expect(shows_search()).toBe(true);
        await go_to("#inbox");
        expect(shows_search()).toBe(false);
    });

    it("titles a phone's main screens", async () => {
        const {container} = await render_at("#recent");
        const title = (): string | null | undefined => {
            flush();
            return container.querySelector(".phone-bar-large-title")?.textContent;
        };
        expect(title()).toBe("Recent");
        await go_to("#narrow/is/mentioned");
        expect(title()).toBe("Mentions");
        await go_to("#drafts");
        expect(title()).toBeUndefined();
        expect(container.querySelector(".phone-bar-name")!.textContent).toBe("Drafts");
        await go_to("#narrow/channel/9-Denmark/topic/castle");
        expect(container.querySelector(".phone-bar-name")!.textContent).toBe("castle");
        expect(container.querySelector(".phone-bar-channel")!.textContent).toBe("Denmark");
    });

    it("skips to the main column from the page's first control", async () => {
        const {container} = await render_at("");
        const skip = container.querySelector<HTMLButtonElement>("a, button, input")!;
        expect(skip.textContent).toBe("Skip to main content");
        skip.click();
        const main = container.querySelector("main")!;
        expect(document.activeElement).toBe(main);
        // A click in the main column does not focus it.
        main.blur();
        expect(main.hasAttribute("tabindex")).toBe(false);
    });

    it("moves focus into the opened sidebar and back to the button", async () => {
        const {container} = await render_at("");
        const toggle = container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!;
        const column = container.querySelector<HTMLElement>(".app-left-column")!;
        toggle.click();
        flush();
        expect(document.activeElement).toBe(column);

        document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(document.activeElement).toBe(toggle);
    });

    it("opens the user list as an overlay, one sidebar at a time", async () => {
        const {container} = await render_at("#inbox");
        const left_toggle = container.querySelector<HTMLButtonElement>(
            ".left-sidebar-toggle-button",
        )!;
        const toggle = container.querySelector<HTMLButtonElement>(".right-sidebar-toggle-button")!;
        const column = container.querySelector<HTMLElement>(".app-right-column")!;
        expect(toggle.getAttribute("aria-label")).toBe("Users");
        expect(toggle.getAttribute("aria-controls")).toBe(column.id);
        // Not drawn before it shows.
        expect(column.childElementCount).toBe(0);
        const open_overlay = (): string[] => {
            flush();
            return [
                ...container.querySelectorAll(".app-left-column-open, .app-right-column-open"),
            ].map((element) => element.className);
        };

        toggle.click();
        expect(open_overlay()).toEqual(["app-right-column app-right-column-open"]);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        // Focus moves to the filter.
        expect(document.activeElement).toBe(column.querySelector("input"));

        left_toggle.click();
        expect(open_overlay()).toEqual(["app-left-column page-colors app-left-column-open"]);
        toggle.click();
        expect(open_overlay()).toEqual(["app-right-column app-right-column-open"]);

        const user_list = column.firstElementChild;
        container.querySelector<HTMLElement>(".sidebar-backdrop-right")!.click();
        expect(open_overlay()).toEqual([]);
        expect(document.activeElement).toBe(toggle);
        // It keeps its scroll position for the next time.
        expect(column.firstElementChild).toBe(user_list);

        toggle.click();
        expect(open_overlay()).toEqual(["app-right-column app-right-column-open"]);
        document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        expect(open_overlay()).toEqual([]);

        toggle.click();
        await go_to("#narrow/channel/9-Denmark");
        expect(open_overlay()).toEqual([]);
    });

    it("filters users on W, showing the user list first", async () => {
        const press_w = (): void => {
            document.body.dispatchEvent(
                new KeyboardEvent("keydown", {key: "w", code: "KeyW", bubbles: true}),
            );
            flush();
        };
        const {container} = await render_at("");
        const column = container.querySelector<HTMLElement>(".app-right-column")!;
        press_w();
        expect(column.classList.contains("app-right-column-open")).toBe(true);
        expect(document.activeElement).toBe(column.querySelector("input"));
        rendered!.dispose();

        stub_media_queries(1440);
        localStorage.setItem(SIDEBARS_STORAGE_KEY, JSON.stringify({left: false, right: true}));
        const wide = await render_at("");
        const layout = wide.container.querySelector(".app-layout")!;
        expect(layout.classList.contains("app-layout-right-sidebar-hidden")).toBe(true);
        press_w();
        expect(layout.classList.contains("app-layout-right-sidebar-hidden")).toBe(false);
        expect(document.activeElement).toBe(
            wide.container.querySelector(":scope .app-right-column input"),
        );
    });

    it("hides the user list when the organization turns off presence", async () => {
        const {container, update} = await render_at("");
        const layout = container.querySelector(".app-layout")!;
        expect(layout.classList.contains("app-layout-without-user-list")).toBe(false);
        update((draft) => {
            draft.realm.realm_presence_disabled = true;
        });
        expect(layout.classList.contains("app-layout-without-user-list")).toBe(true);
        expect(container.querySelector(".app-right-column")).toBeNull();
        expect(container.querySelector(".right-sidebar-toggle-button")).toBeNull();
    });

    it("offers a spectator to log in, without a user list or personal menu", async () => {
        const {container, update, actions} = await render_at("");
        expect(container.querySelector(".navbar-log-in-button")).toBeNull();
        const you_tab = (): Element | undefined =>
            [...container.querySelectorAll(".phone-tab")].find((tab) => tab.textContent === "You");
        expect(you_tab()).toBeDefined();
        update((draft) => {
            draft.is_spectator = true;
        });
        expect(container.querySelector(".app-right-column")).toBeNull();
        expect(you_tab()).toBeUndefined();
        expect(container.querySelector(".phone-you")).toBeNull();
        container.querySelector<HTMLButtonElement>(".navbar-log-in-button")!.click();
        expect(actions.calls).toContainEqual(["log_in"]);
    });

    it("gives a spectator's phone labeled tabs for help and the settings", async () => {
        const {container, update} = await render_at("");
        const button = (name: string): Element =>
            container.querySelector(`.phone-tabs .${name}-menu-button`)!;
        // Others open these menus from their own tab.
        expect(button("help").textContent).toBe("");
        expect(button("help").getAttribute("aria-label")).toBe("Help menu");
        update((draft) => {
            draft.is_spectator = true;
        });
        for (const [name, label] of [
            ["help", "Help"],
            ["gear", "Settings"],
        ] as const) {
            expect(button(name).textContent).toBe(label);
            expect(button(name).getAttribute("aria-label")).toBe(label);
            expect(button(name).classList.contains("phone-tab")).toBe(true);
        }
    });

    it("follows the user's fluid layout width setting", async () => {
        const {container, update} = await render_at("");
        const layout = container.querySelector(".app-layout")!;
        expect(layout.classList.contains("app-layout-fluid")).toBe(false);
        update((draft) => {
            draft.user_settings.fluid_layout_width = true;
        });
        expect(layout.classList.contains("app-layout-fluid")).toBe(true);
    });

    it("follows the user's theme setting, live", async () => {
        const {update} = await render_at("");
        const root = document.documentElement;
        expect(root.style.getPropertyValue("--page-color-scheme")).toBe("");
        update((draft) => {
            draft.settings_data["user_settings"] = {color_scheme: 2};
        });
        expect(root.style.getPropertyValue("--page-color-scheme")).toBe("dark");
        update((draft) => {
            draft.settings_data["user_settings"] = {color_scheme: 3};
        });
        expect(root.style.getPropertyValue("--page-color-scheme")).toBe("light");
        rendered?.dispose();
        rendered = undefined;
        expect(root.style.getPropertyValue("--page-color-scheme")).toBe("");
    });

    it("follows the user's font size and line spacing settings, live", async () => {
        const {update} = await render_at("");
        const root = document.documentElement.style;
        expect(root.getPropertyValue("--base-font-size-px")).toBe("15px");
        expect(root.getPropertyValue("--base-line-height-unitless")).toBe("1.4");
        update((draft) => {
            draft.settings_data["user_settings"] = {
                web_font_size_px: 18,
                web_line_height_percent: 149,
            };
        });
        expect(root.getPropertyValue("--base-font-size-px")).toBe("17px");
        expect(root.getPropertyValue("--base-line-height-unitless")).toBe("1.49");
        rendered?.dispose();
        rendered = undefined;
        expect(root.getPropertyValue("--base-font-size-px")).toBe("");
    });

    it("follows the organization's size of media previews, live", async () => {
        const {update} = await render_at("");
        const root = document.documentElement.style;
        expect(root.getPropertyValue("--media-preview-max-height")).toBe("10em");
        update((draft) => {
            draft.settings_data["realm_media_preview_size"] = 150;
        });
        expect(root.getPropertyValue("--media-preview-max-height")).toBe("15em");
    });

    // The left sidebar's own Q handler focuses its filter.
    it("shows the left sidebar for q, and focuses the user list's filter for w", async () => {
        const {container} = await render_at("");
        const press = (key: string): void => {
            document.body.dispatchEvent(
                new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
            );
            flush();
        };
        press("q");
        expect(container.querySelector(".app-left-column-open")).not.toBeNull();
        press("w");
        expect(container.querySelector(".app-left-column-open")).toBeNull();
        expect(container.querySelector(".app-right-column-open")).not.toBeNull();
        expect(document.activeElement).toBe(
            container.querySelector(":scope .stub-right-sidebar input"),
        );
    });

    it("shows a hidden sidebar column for q", async () => {
        stub_media_queries(1440);
        localStorage.setItem(SIDEBARS_STORAGE_KEY, JSON.stringify({left: true, right: false}));
        const {container} = await render_at("");
        document.body.dispatchEvent(
            new KeyboardEvent("keydown", {key: "q", bubbles: true, cancelable: true}),
        );
        flush();
        const layout = container.querySelector(".app-layout")!;
        expect(layout.classList.contains("app-layout-left-sidebar-hidden")).toBe(false);
    });

    it("ignores other keys while the sidebar is open", async () => {
        const {container} = await render_at("");
        container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!.click();
        document.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter"}));
        flush();
        expect(
            container.querySelector(".app-left-column")!.classList.contains("app-left-column-open"),
        ).toBe(true);
    });

    it("shows signs in place of a hidden left sidebar, whose edge can be dragged", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("#recent");
        const layout = container.querySelector<HTMLElement>(".app-layout")!;
        const edge = container.querySelector<HTMLElement>(".sidebar-resize-edge")!;
        edge.dispatchEvent(new KeyboardEvent("keydown", {key: "Home", bubbles: true}));
        flush();
        expect(layout.style.getPropertyValue("--open-left-sidebar-width")).toContain("200");
        expect(container.querySelector(".sidebar-rail")).toBeNull();

        const toggle = container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!;
        toggle.click();
        flush();
        expect(container.querySelector(".sidebar-resize-edge")).toBeNull();
        expect(
            container.querySelector(":scope .sidebar-rail [aria-current='page']")!.textContent,
        ).toBe("Recent");
        // Out of sight, the sidebar keeps its place.
        expect(container.querySelector(".stub-left-sidebar")).not.toBeNull();

        toggle.click();
        flush();
        expect(container.querySelector(".sidebar-rail")).toBeNull();
    });

    it("hides and shows the sidebars at a wide width, remembering it", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("");
        const layout = container.querySelector(".app-layout")!;
        const left_toggle = container.querySelector<HTMLButtonElement>(
            ".left-sidebar-toggle-button",
        )!;
        const right_toggle = container.querySelector<HTMLButtonElement>(
            ".right-sidebar-toggle-button",
        )!;
        const hidden = (): string[] => {
            flush();
            return [...layout.classList].filter((name) => name.endsWith("-hidden"));
        };
        expect(hidden()).toEqual([]);
        expect(left_toggle.getAttribute("aria-expanded")).toBe("true");
        expect(right_toggle.getAttribute("aria-expanded")).toBe("true");

        left_toggle.click();
        expect(hidden()).toEqual(["app-layout-left-sidebar-hidden"]);
        expect(left_toggle.getAttribute("aria-expanded")).toBe("false");
        right_toggle.click();
        expect(hidden()).toEqual([
            "app-layout-left-sidebar-hidden",
            "app-layout-right-sidebar-hidden",
        ]);
        expect(right_toggle.getAttribute("aria-expanded")).toBe("false");
        // No overlay opens.
        expect(container.querySelector(".sidebar-backdrop")).toBeNull();
        expect(JSON.parse(localStorage.getItem(SIDEBARS_STORAGE_KEY)!)).toEqual({
            left: true,
            right: true,
        });

        rendered!.dispose();
        const again = await render_at("");
        expect(
            again.container
                .querySelector(".app-layout")!
                .classList.contains("app-layout-left-sidebar-hidden"),
        ).toBe(true);
        again.container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!.click();
        flush();
        expect(JSON.parse(localStorage.getItem(SIDEBARS_STORAGE_KEY)!)).toEqual({
            left: false,
            right: true,
        });
    });

    it("opens the user list as an overlay below the xl breakpoint", async () => {
        stub_media_queries(1100);
        const {container} = await render_at("");
        const right_toggle = container.querySelector<HTMLButtonElement>(
            ".right-sidebar-toggle-button",
        )!;
        expect(right_toggle.getAttribute("aria-expanded")).toBe("false");
        right_toggle.click();
        flush();
        expect(container.querySelector(".app-right-column-open")).not.toBeNull();
        expect(right_toggle.getAttribute("aria-expanded")).toBe("true");
        // The left sidebar is still a column.
        container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!.click();
        flush();
        expect(container.querySelector(".app-left-column-open")).toBeNull();
        expect(
            container
                .querySelector(".app-layout")!
                .classList.contains("app-layout-left-sidebar-hidden"),
        ).toBe(true);

        // Widening the window makes the user list a column again.
        set_window_width(1300);
        flush();
        expect(container.querySelector(".app-right-column-open")).toBeNull();
        expect(right_toggle.getAttribute("aria-expanded")).toBe("true");
    });

    it("closes the user list when the window gets too narrow for the left sidebar", async () => {
        stub_media_queries(1024);
        const {container} = await render_at("#feed");
        container.querySelector<HTMLElement>(".right-sidebar-toggle-button")!.click();
        flush();
        expect(container.querySelector(".app-right-column-open")).not.toBeNull();

        set_window_width(700);
        flush();
        expect(container.querySelector(".app-right-column-open")).toBeNull();
    });

    it("makes a sidebar an overlay when larger text needs its room", async () => {
        stub_media_queries(900);
        const {container, update} = await render_at("#inbox");
        // The navbar's button, or a phone's tab.
        const left_toggle = (): HTMLButtonElement =>
            container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!;
        expect(left_toggle().getAttribute("aria-expanded")).toBe("true");
        update((draft) => {
            draft.settings_data["user_settings"] = {web_font_size_px: 20};
        });
        expect(left_toggle().getAttribute("aria-expanded")).toBe("false");
        left_toggle().click();
        flush();
        expect(container.querySelector(".app-left-column-open")).not.toBeNull();
        // The queries of the new size follow the window too.
        set_window_width(1000);
        flush();
        expect(container.querySelector(".app-left-column-open")).toBeNull();
        expect(left_toggle().getAttribute("aria-expanded")).toBe("true");
    });

    it("has the search box in the navbar", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("");
        const navbar = container.querySelector(".app-navbar")!;
        expect(navbar.querySelector(".search-box-button")).not.toBeNull();
        expect(navbar.querySelector(".search-box-open-button")!.getAttribute("aria-label")).toBe(
            "Search",
        );
    });

    it("leads from the organization to the home view", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("#narrow/channel/9-Denmark");
        const brand = container.querySelector<HTMLAnchorElement>(".realm-brand")!;
        expect(brand.getAttribute("href")).toBe("#");
        expect(brand.querySelector(".realm-brand-name")!.textContent).toBe("Zulip Dev");
        // The organization has no uploaded icon.
        expect(brand.querySelector(".realm-icon-tile")!.textContent).toBe("Z");
    });
});

describe("AppLayout with a conversation beside the Inbox", () => {
    const lunch = {kind: "topic", channel_id: 9, topic: "lunch"};
    const lunch_hash = "#narrow/channel/9-Denmark/topic/lunch";
    let main_width = 0;
    let measure: (() => void)[] = [];

    beforeEach(() => {
        main_width = 900;
        measure = [];
        vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => main_width);
        vi.stubGlobal(
            "ResizeObserver",
            class {
                observe = vi.fn();
                disconnect = vi.fn();

                constructor(callback: () => void) {
                    measure.push(callback);
                }
            },
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function set_main_width(width: number): void {
        main_width = width;
        for (const callback of measure) {
            callback();
        }
        flush();
    }

    function open_lunch(): void {
        open_beside_inbox(lunch_hash);
        flush();
    }

    const region_names = (container: HTMLElement): (string | null)[] =>
        [...container.querySelectorAll(":scope main [role='region']")].map((region) =>
            region.getAttribute("aria-label"),
        );

    it("opens nothing by itself, and then the conversation next to the list", async () => {
        stub_media_queries(1440);
        const {container} = await render_at("#inbox");
        flush();
        expect(region_names(container)).toEqual(["Inbox", "Conversation"]);
        expect(text(container, ".no-conversation-open-title")).toBe("No conversation open");
        expect(container.querySelector(".stub-message-feed")).toBeNull();
        const list = container.querySelector(".stub-inbox");
        const compose = container.querySelector(".stub-compose-box");

        open_lunch();
        expect(container.querySelector(".no-conversation-open")).toBeNull();
        for (const selector of [".stub-message-feed", ".stub-compose-box", ".stub-right-sidebar"]) {
            expect(narrow_shown(container, selector)).toEqual(lunch);
        }
        expect(container.querySelector(".stub-inbox")).toBe(list);
        expect(container.querySelector(".stub-compose-box")).toBe(compose);
        // The page is still the Inbox.
        expect(window.location.hash).toBe("#inbox");
        expect(document.title).toBe("Inbox - Zulip Dev - Zulip");
        expect(narrow_shown(container, ".stub-left-sidebar")).toBeNull();
    });

    it("shows the conversation whole where both do not fit", async () => {
        const {container} = await render_at("#inbox");
        flush();
        open_lunch();
        const feed = container.querySelector(".stub-message-feed");
        const list = container.querySelector(".stub-inbox");
        set_main_width(859);
        expect(region_names(container)).toEqual([]);
        expect(list!.closest(".list-behind-conversation")).not.toBeNull();
        expect(container.querySelector(".stub-message-feed")).toBe(feed);
        expect(document.title).toBe("#Denmark > lunch - Zulip Dev - Zulip");
        set_main_width(860);
        expect(container.querySelector(".stub-message-feed")).toBe(feed);
        expect(container.querySelector(".stub-inbox")).toBe(list);
        expect(region_names(container)).toEqual(["Inbox", "#Denmark > lunch"]);

        // A phone's back button returns to the list.
        set_main_width(400);
        container.querySelector<HTMLElement>(".navbar-back-button")!.click();
        flush();
        expect(is_open_beside_inbox()).toBe(false);
        expect(container.querySelector(".stub-message-feed")).toBeNull();
        expect(container.querySelector(".list-behind-conversation")).toBeNull();
        expect(window.location.hash).toBe("#inbox");
    });

    it("tells screen readers what opened, and lets Tab go on from there", async () => {
        const {container} = await render_at("#inbox");
        flush();
        const focused: unknown[] = [];
        container.addEventListener("focusin", (event) => {
            focused.push(event.target);
        });
        open_lunch();
        await Promise.resolve();
        const pane = container.querySelector('[role="region"][aria-label="#Denmark > lunch"]');
        expect(container.querySelector(".live-announcer")!.textContent).toBe("#Denmark > lunch");
        expect(focused).toEqual([pane]);
        // The keyboard shortcuts need the focus on the page.
        expect(document.activeElement).toBe(document.body);

        // The focus stays in a message that is being written.
        const field = document.createElement("textarea");
        container.append(field);
        field.focus();
        open_beside_inbox("#narrow/channel/9-Denmark/topic/dinner");
        flush();
        await Promise.resolve();
        expect(document.activeElement).toBe(field);
    });

    it("closes the conversation when the user goes to the Inbox, or leaves it", async () => {
        const {container} = await render_at("#inbox");
        flush();
        open_lunch();
        const inbox_link = document.createElement("a");
        inbox_link.href = "#inbox";
        container.append(inbox_link);
        inbox_link.click();
        await next_task();
        flush();
        expect(link_beside_inbox()).toBeUndefined();

        open_lunch();
        await go_to("#recent");
        expect(link_beside_inbox()).toBeUndefined();
        expect(container.querySelector(".stub-message-feed")).toBeNull();
    });
});
