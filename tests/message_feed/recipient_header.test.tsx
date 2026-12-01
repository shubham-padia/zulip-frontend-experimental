import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, expect, it, vi} from "vitest";

import {
    MessageActionsContext,
    create_message_actions,
} from "../../src/message_actions/message_actions.ts";
import type {MessageActions} from "../../src/message_actions/message_actions.ts";
import {RecipientHeader} from "../../src/message_feed/recipient_header.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {Message} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel_message,
    make_direct_message,
    make_fake_actions,
    make_user_group,
} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeAll(() => {
    stub_popover_api();
});

afterEach(() => {
    close_popover();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

const combined_feed: Narrow = {kind: "combined_feed"};
const now = new Date(2026, 10, 30, 12);
const today = new Date(2026, 10, 30, 9).getTime() / 1000;

function render_header(message: Message, narrow: Narrow = combined_feed): HTMLElement {
    const app = render_with_app(() => (
        <RecipientHeader message={message} narrow={narrow} year_changed={false} now={now} />
    ));
    return app.container.querySelector(".recipient-header")!;
}

it("names the channel and topic in the combined feed", () => {
    const header = render_header(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch", timestamp: today}),
    );
    const channel = header.querySelector("a.recipient-header-channel-name")!;
    expect(channel.textContent).toBe("Denmark");
    expect(channel.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
    const topic = header.querySelector("a.recipient-header-topic")!;
    expect(topic.textContent).toBe("lunch");
    expect(topic.getAttribute("href")).toBe("#narrow/channel/9-Denmark/topic/lunch");
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("#42c071");
    expect(header.querySelector(".recipient-header-date")!.textContent).toBe("Today");
});

it("names the channel in the other views that mix channels", () => {
    for (const narrow of [
        {kind: "mentions"},
        {kind: "starred"},
        {kind: "my_reactions"},
    ] satisfies Narrow[]) {
        const header = render_header(make_channel_message({id: 1}), narrow);
        expect(header.querySelector(".recipient-header-channel-name")?.textContent).toBe("Denmark");
    }
});

it("shows only the topic in a channel or topic view", () => {
    for (const narrow of [
        {kind: "channel", channel_id: 9},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    ] satisfies Narrow[]) {
        const header = render_header(make_channel_message({id: 1}), narrow);
        expect(header.querySelector(".recipient-header-channel-name")).toBeNull();
        expect(header.querySelector(".recipient-header-topic")!.textContent).toBe("lunch");
    }
});

it("handles the empty topic and unknown channels", () => {
    const header = render_header(make_channel_message({id: 1, stream_id: 99, topic: ""}));
    expect(header.querySelector(".recipient-header-channel-name")!.textContent).toBe(
        "Unknown channel",
    );
    const topic = header.querySelector(".recipient-header-topic")!;
    expect(topic.textContent).toBe("general chat");
    expect(topic.classList.contains("recipient-header-topic-empty")).toBe(true);
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("");
});

it("names the empty topic as the realm does", () => {
    const app = render_with_app(() => (
        <RecipientHeader
            message={make_channel_message({id: 1, topic: ""})}
            narrow={combined_feed}
            year_changed={false}
            now={now}
        />
    ));
    app.update((draft) => {
        draft.realm.realm_empty_topic_display_name = "misc";
    });
    expect(app.container.querySelector(".recipient-header-topic")!.textContent).toBe("misc");
});

it("names the other people in a direct message conversation", () => {
    const header = render_header(
        make_direct_message({id: 1, recipient_ids: [8, 11, 12, 99], timestamp: today}),
        {kind: "dm", user_ids: [8, 12, 99]},
    );
    expect(header.classList.contains("recipient-header-dm")).toBe(true);
    const link = header.querySelector("a")!;
    expect(link.textContent).toBe("You and King Hamlet, Othello, the Moor of Venice, Unknown user");
    expect(link.getAttribute("href")).toBe("#narrow/dm/8,12,99-group");
});

it("says when the conversation is with yourself", () => {
    const header = render_header(make_direct_message({id: 1, recipient_ids: [11]}));
    expect(header.querySelector("a")!.textContent).toBe("Messages with yourself");
    expect(header.querySelector("a")!.getAttribute("href")).toBe("#narrow/dm/11-Iago");
});

function render_in_feed(message: Message): {
    header: HTMLElement;
    message_actions: MessageActions;
    actions: ReturnType<typeof make_fake_actions>;
} {
    const state = make_app_state();
    state.messages[message.id] = message;
    // Everyone may move messages between topics.
    state.user_groups[15] = make_user_group({
        id: 15,
        name: "role:everyone",
        is_system_group: true,
        members: [11],
    });
    const actions = make_fake_actions();
    let message_actions: MessageActions | undefined;
    const app = render_with_app(
        () => {
            const [selected_id, set_selected_id] = createSignal<number | undefined>(undefined);
            message_actions = create_message_actions({
                narrow: combined_feed,
                state,
                actions,
                selection: {selected_id, set_selected_id},
            });
            return (
                <MessageActionsContext value={message_actions}>
                    <RecipientHeader
                        message={message}
                        narrow={combined_feed}
                        year_changed={false}
                        now={now}
                    />
                </MessageActionsContext>
            );
        },
        {state, actions},
    );
    return {
        header: app.container.querySelector(".recipient-header")!,
        message_actions: message_actions!,
        actions,
    };
}

it("offers the topic's actions in a channel header", () => {
    const {header, message_actions} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch", timestamp: today}),
    );
    const labels = [
        ...header.querySelector(".recipient-header-controls")!.querySelectorAll(":scope > button"),
    ].map((button) => button.getAttribute("aria-label"));
    expect(labels).toEqual([
        "Edit topic",
        "Mark as resolved",
        "Copy link to topic",
        "Notifications are based on your configuration for this channel.",
        "Topic actions",
    ]);
    header.querySelector<HTMLElement>(".recipient-header-edit-topic")!.click();
    flush();
    expect(message_actions.moving()).toBe(1);
});

it("resolves the topic through the block's first message", async () => {
    const {header, actions} = render_in_feed(
        make_channel_message({id: 5, stream_id: 9, topic: "lunch"}),
    );
    const toggle = header.querySelector<HTMLButtonElement>(".recipient-header-resolve")!;
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    toggle.click();
    flush();
    // The toggle waits for the server.
    expect(toggle.disabled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
    expect(actions.calls).toEqual([["toggle_topic_resolved", 5, "lunch"]]);
    expect(toggle.disabled).toBe(false);
});

it("shows a resolved topic's toggle as on, and unresolves it", async () => {
    const {header, actions} = render_in_feed(
        make_channel_message({id: 5, stream_id: 9, topic: "✔ lunch"}),
    );
    const toggle = header.querySelector<HTMLButtonElement>(".recipient-header-resolve")!;
    expect(toggle.getAttribute("aria-label")).toBe("Mark as unresolved");
    expect(toggle.classList.contains("recipient-header-control-on")).toBe(true);
    toggle.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(actions.calls).toEqual([["toggle_topic_resolved", 5, "✔ lunch"]]);
});

it("never offers to resolve general chat", () => {
    const {header} = render_in_feed(make_channel_message({id: 5, stream_id: 9, topic: ""}));
    expect(header.querySelector(".recipient-header-resolve")).toBeNull();
});

it("opens the topic menu from the header", () => {
    const {header} = render_in_feed(make_channel_message({id: 1, stream_id: 9, topic: "lunch"}));
    const menu = header.querySelector<HTMLElement>(".recipient-header-topic-menu")!;
    menu.click();
    flush();
    expect(open_popover()).toMatchObject({kind: "topic", channel_id: 9, topic: "lunch"});
    expect(menu.getAttribute("aria-expanded")).toBe("true");
});

it("copies a link to the topic", async () => {
    const write_text = vi.fn(async (_text: string) => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
    const {header, message_actions} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
    );
    header.querySelector<HTMLElement>(".recipient-header-copy-link")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(write_text).toHaveBeenCalledWith(
        expect.stringMatching(/\/#narrow\/channel\/9-Denmark\/topic\/lunch$/),
    );
    expect(message_actions.notice()?.text).toBe("Copied link to topic.");
});

it("changes the topic's visibility policy from the header", () => {
    const {header, actions} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
    );
    const menu = header
        .querySelector(".recipient-header-controls")!
        .querySelector<HTMLElement>(".view-menu")!;
    menu.showPopover();
    menu.querySelector<HTMLButtonElement>(".view-menu-item")!.click();
    flush();
    expect(actions.calls).toEqual([["set_topic_visibility_policy", 9, "lunch", "followed"]]);
});

it("offers no topic actions in a direct message header", () => {
    const {header} = render_in_feed(make_direct_message({id: 1, recipient_ids: [8, 11]}));
    expect(header.querySelector(".recipient-header-controls")).toBeNull();
});
