import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {AppLayout} from "../../src/layout/app_layout.tsx";
import {make_channel} from "../fixtures/app_state.ts";
import {type RenderedApp, render_with_app} from "../fixtures/render_app.tsx";

// The views other streams build are replaced by stubs that show the
// narrow they get.
vi.mock("../../src/left_sidebar/left_sidebar.tsx", () => ({
    LeftSidebar: (props: {narrow: unknown}) => (
        <div class="stub-left-sidebar">{JSON.stringify(props.narrow)}</div>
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

afterEach(async () => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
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
    it("shows the combined feed for an empty hash", async () => {
        const {container} = await render_at("");
        expect(text(container, ".narrow-title-name")).toBe("Combined feed");
        expect(text(container, ".narrow-title-description")).toBe(
            "All your messages except those in muted channels and topics.",
        );
        for (const selector of [".stub-left-sidebar", ".stub-message-feed", ".stub-compose-box"]) {
            expect(narrow_shown(container, selector)).toEqual({kind: "combined_feed"});
        }
        const compose = container.querySelector(".stub-compose-box")!;
        expect(compose.closest(".message-sheet")).not.toBeNull();
        expect(compose.closest(".compose-area")?.previousElementSibling?.className).toBe(
            "message-feed-area",
        );
    });

    it("shows a channel in its color, with its description", async () => {
        const {container, set_state} = await render_at("#narrow/channel/9-Denmark");
        set_state((draft) => {
            draft.channels[9]!.description = "Something is rotten";
        });
        const name = container.querySelector<HTMLElement>(".narrow-title-name")!;
        expect(name.textContent).toBe("Denmark");
        expect(name.style.getPropertyValue("--color-channel")).toBe("#76ce90");
        expect(text(container, ".narrow-title-description")).toBe("Something is rotten");
        expect(narrow_shown(container, ".stub-message-feed")).toEqual({
            kind: "channel",
            channel_id: 9,
        });
    });

    it("shows a lock for a private channel, and no empty description", async () => {
        const {container, set_state} = await render_at("#narrow/channel/9-Denmark");
        const public_icon = container.querySelector(".narrow-title-icon")!.innerHTML;
        set_state((draft) => {
            draft.channels[9]!.invite_only = true;
        });
        expect(container.querySelector(".narrow-title-icon")!.innerHTML).not.toBe(public_icon);
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("shows the channel and topic of a topic", async () => {
        const {container} = await render_at("#narrow/channel/9-Denmark/topic/lunch");
        expect(text(container, ".narrow-title-channel-name")).toBe("Denmark");
        expect(text(container, ".narrow-title-topic")).toBe("lunch");
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("shows the empty topic as general chat", async () => {
        const {container} = await render_at("#narrow/channel/9-Denmark/topic/");
        expect(text(container, ".narrow-title-empty-topic")).toBe("general chat");
    });

    it("shows an unknown channel", async () => {
        const {container} = await render_at("#narrow/channel/99-Rome");
        expect(text(container, ".narrow-title-name")).toBe("Unknown channel");
        expect(text(container, ".narrow-title-description")).toBe(
            "This channel does not exist or is private.",
        );
        await go_to("#narrow/channel/99-Rome/topic/lunch");
        expect(text(container, ".narrow-title-name")).toBe("Unknown channel");
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it.each([
        ["#narrow/dm/8-King-Hamlet", "King Hamlet"],
        ["#narrow/dm/12,8-group", "King Hamlet and Othello, the Moor of Venice"],
        ["#narrow/dm/11-Iago", "Messages with yourself"],
        ["#narrow/dm/99-Someone", "Unknown user (99)"],
    ])("shows the participants of %s", async (hash, title) => {
        const {container} = await render_at(hash);
        expect(text(container, ".narrow-title-name")).toBe(title);
    });

    it("follows hash changes", async () => {
        const {container} = await render_at("");
        await go_to("#narrow/channel/10-Verona");
        expect(text(container, ".narrow-title-name")).toBe("Verona");
        expect(narrow_shown(container, ".stub-compose-box")).toEqual({
            kind: "channel",
            channel_id: 10,
        });
    });

    it("says when a view is not available yet", async () => {
        const {container} = await render_at("#inbox");
        expect(text(container, ".unsupported-view-message")).toBe(
            "This view is not available yet.",
        );
        const link = container.querySelector<HTMLAnchorElement>(".unsupported-view-link")!;
        expect(link.textContent).toBe("Go to combined feed");
        expect(link.getAttribute("href")).toBe("#feed");
        expect(container.querySelector(".stub-message-feed")).toBeNull();
        expect(container.querySelector(".stub-compose-box")).toBeNull();
        expect(container.querySelector(".narrow-title")).toBeNull();
        expect(narrow_shown(container, ".stub-left-sidebar")).toEqual({kind: "combined_feed"});

        await go_to("#feed");
        expect(text(container, ".narrow-title-name")).toBe("Combined feed");
    });

    it("updates the title when a channel is renamed", async () => {
        const {container, set_state} = await render_at("#narrow/channel/9-Denmark");
        set_state((draft) => {
            draft.channels[9] = make_channel({stream_id: 9, name: "Elsinore"});
        });
        expect(text(container, ".narrow-title-name")).toBe("Elsinore");
    });

    it("opens and closes the left sidebar overlay", async () => {
        const {container} = await render_at("");
        const toggle = container.querySelector<HTMLButtonElement>(".left-sidebar-toggle-button")!;
        const column = container.querySelector(".app-left-column")!;
        expect(toggle.getAttribute("aria-controls")).toBe(column.id);
        const is_open = (): boolean => {
            flush();
            return column.classList.contains("app-left-column-open");
        };
        expect(toggle.getAttribute("aria-expanded")).toBe("false");

        toggle.click();
        expect(is_open()).toBe(true);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        toggle.click();
        expect(is_open()).toBe(false);

        toggle.click();
        document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}));
        expect(is_open()).toBe(false);

        toggle.click();
        expect(is_open()).toBe(true);
        container.querySelector<HTMLElement>(".left-sidebar-backdrop")!.click();
        expect(is_open()).toBe(false);
        expect(container.querySelector(".left-sidebar-backdrop")).toBeNull();

        toggle.click();
        expect(is_open()).toBe(true);
        await go_to("#narrow/channel/9-Denmark");
        expect(is_open()).toBe(false);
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

    it("logs out from the realm menu", async () => {
        const {container, actions} = await render_at("");
        const button = container.querySelector<HTMLButtonElement>(".realm-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Main menu");
        expect(text(container, ".realm-name")).toBe("Zulip Dev");
        const menu = container.querySelector<HTMLElement>(".realm-menu")!;
        expect(button.getAttribute("popovertarget")).toBe(menu.id);
        expect(text(container, ".realm-menu-user-name")).toBe("Iago");
        expect(text(container, ".realm-menu-user-email")).toBe("iago@zulip.com");

        menu.dispatchEvent(new Event("beforetoggle"));
        expect(menu.style.top).toBe("4px");

        container.querySelector<HTMLButtonElement>(".realm-menu-item")!.click();
        expect(actions.calls).toEqual([["log_out"]]);
    });
});
