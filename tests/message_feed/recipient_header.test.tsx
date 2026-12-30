import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {UserListContext} from "../../src/layout/user_list_context.ts";
import {
    MessageActionsContext,
    create_message_actions,
} from "../../src/message_actions/message_actions.ts";
import type {MessageActions} from "../../src/message_actions/message_actions.ts";
import {DateDivider} from "../../src/message_feed/date_divider.tsx";
import {take_opening_place} from "../../src/message_feed/opening_place.ts";
import {RecipientHeader} from "../../src/message_feed/recipient_header.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppActions, AppState, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {press_esc_in_dialog} from "../fixtures/dialog.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const now = new Date(2026, 10, 30, 12);
const today = new Date(2026, 10, 30, 9).getTime() / 1000;

beforeAll(() => {
    stub_popover_api();
});

// The limits on moving messages count from the real clock, so the
// clock is set to the day of the messages.
beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"], now});
});

afterEach(() => {
    vi.useRealTimers();
    close_popover();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

const combined_feed: Narrow = {kind: "combined_feed"};

function render_header(message: Message, narrow: Narrow = combined_feed): HTMLElement {
    const app = render_with_app(() => <RecipientHeader message={message} narrow={narrow} />);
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
    expect(channel.getAttribute("data-tooltip")).toBe("Go to #Denmark");
    expect(channel.getAttribute("data-tooltip-hotkey")).toBe("S");
    expect(topic.getAttribute("data-tooltip")).toBe("Go to #Denmark > lunch");
    expect(topic.getAttribute("data-tooltip-hotkey")).toBe("S");
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("#42c071");
});

it("shows who writes in a topic in its title, the last one first", () => {
    const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const state = make_app_state();
    const [first, second] = Object.values(state.users);
    const messages = [first!, second!, first!].map((sender, index) =>
        make_channel_message({
            id: index + 1,
            stream_id: 9,
            topic: "lunch",
            sender_id: sender.user_id,
        }),
    );
    for (const message of messages) {
        state.messages[message.id] = message;
    }
    state.narrows["topic:9:lunch"] = make_narrow_messages({message_ids: [1, 2, 3]});
    const {container, update} = render_with_app(
        () => <RecipientHeader message={messages[0]!} narrow={narrow} is_title={true} />,
        {state},
    );
    expect(container.querySelector(".conversation-people-count")!.textContent).toBe(
        "2 participants",
    );
    const pictures = container.querySelector<HTMLElement>(".conversation-people-pictures")!;
    expect(pictures.querySelectorAll("img")).toHaveLength(2);
    expect(pictures.dataset["tooltip"]).toBe(`${first!.full_name} and ${second!.full_name}`);

    // A new message brings its sender to the front.
    update((draft) => {
        draft.messages[4] = make_channel_message({
            id: 4,
            stream_id: 9,
            topic: "lunch",
            sender_id: second!.user_id,
        });
        draft.narrows["topic:9:lunch"]!.message_ids.push(4);
    });
    expect(pictures.dataset["tooltip"]).toBe(`${second!.full_name} and ${first!.full_name}`);
});

it("leaves bots out of who writes in a topic, as the user list does", () => {
    const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const state = make_app_state();
    const [person, bot] = Object.values(state.users);
    state.users[bot!.user_id] = {...bot!, is_bot: true};
    const messages = [person!, bot!].map((sender, index) =>
        make_channel_message({
            id: index + 1,
            stream_id: 9,
            topic: "lunch",
            sender_id: sender.user_id,
        }),
    );
    for (const message of messages) {
        state.messages[message.id] = message;
    }
    state.narrows["topic:9:lunch"] = make_narrow_messages({message_ids: [1, 2]});
    const {container} = render_with_app(
        () => <RecipientHeader message={messages[0]!} narrow={narrow} is_title={true} />,
        {state},
    );
    expect(container.querySelector(".conversation-people-count")!.textContent).toBe(
        "1 participant",
    );
});

it("links the channel to its list of topics when the setting says so", () => {
    const state = make_app_state();
    state.user_settings.web_channel_default_view = "list_of_topics";
    const app = render_with_app(
        () => (
            <RecipientHeader
                message={make_channel_message({id: 1, stream_id: 9})}
                narrow={combined_feed}
            />
        ),
        {state},
    );
    const channel = app.container.querySelector("a.recipient-header-channel-name")!;
    expect(channel.getAttribute("href")).toBe("#topics/channel/9-Denmark");
    expect(channel.getAttribute("data-tooltip-hotkey")).toBe("Y");
    app.update((draft) => {
        draft.user_settings.web_channel_default_view = "channel_feed";
    });
    expect(channel.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
});

it("opens the Scroll to popover from a date", () => {
    const {container} = render_with_app(() => (
        <DateDivider timestamp={today} year_changed={false} now={now} narrow={{kind: "starred"}} />
    ));
    const date = container.querySelector("button")!;
    expect(date.textContent).toBe("Today");
    expect(date.dataset["tooltip"]).toBe("Scroll to date");
    expect(date.dataset["tooltipNote"]).toBe("Monday, November 30, 2026");
    expect(date.getAttribute("aria-haspopup")).toBe("menu");
    date.click();
    flush();
    expect(open_popover()).toMatchObject({
        kind: "scroll_to_time",
        narrow: {kind: "starred"},
        timestamp: today,
        anchor: date,
    });
    expect(date.getAttribute("aria-expanded")).toBe("true");
});

it("has no tooltip where the link leads to the open conversation", () => {
    const topic = render_header(make_channel_message({id: 1, stream_id: 9, topic: "lunch"}), {
        kind: "topic",
        channel_id: 9,
        topic: "lunch",
    }).querySelector(".recipient-header-topic")!;
    expect(topic.hasAttribute("data-tooltip")).toBe(false);
    const dm_message = make_direct_message({id: 2});
    const label = ".recipient-header-dm-label";
    expect(render_header(dm_message).querySelector(label)!.hasAttribute("data-tooltip")).toBe(true);
    expect(
        render_header(dm_message, {kind: "dm", user_ids: [11]})
            .querySelector(label)!
            .hasAttribute("data-tooltip"),
    ).toBe(false);
});

it("names the channel in the other views, a topic's included", () => {
    for (const narrow of [
        {kind: "mentions"},
        {kind: "starred"},
        {kind: "my_reactions"},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    ] satisfies Narrow[]) {
        const header = render_header(make_channel_message({id: 1}), narrow);
        expect(header.querySelector(".recipient-header-channel-name")?.textContent).toBe("Denmark");
    }
});

it("shows only the topic in a channel view", () => {
    const header = render_header(make_channel_message({id: 1}), {kind: "channel", channel_id: 9});
    expect(header.querySelector(".recipient-header-channel-name")).toBeNull();
    expect(header.querySelector(".recipient-header-topic")!.textContent).toBe("lunch");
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

it("marks an archived channel, as it is archived", () => {
    const app = render_with_app(() => (
        <RecipientHeader
            message={make_channel_message({id: 1, stream_id: 9, topic: "lunch"})}
            narrow={combined_feed}
        />
    ));
    const header = app.container.querySelector<HTMLElement>(".recipient-header")!;
    expect(header.querySelector(".recipient-header-channel-archived")).toBeNull();
    app.update((draft) => {
        const channel = draft.channels[9]!;
        channel.is_archived = true;
        draft.archived_channels[9] = channel;
        Reflect.deleteProperty(draft.channels, 9);
    });
    const name = header.querySelector(".recipient-header-channel-name")!;
    expect(name.querySelector(".recipient-header-channel-label")!.textContent).toBe("Denmark");
    expect(name.querySelector(".recipient-header-channel-archived")!.textContent).toBe(
        "(archived)",
    );
    expect(name.querySelector(".zulip-icon-archive")).not.toBeNull();
    // The user's color for it stays.
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("#42c071");
});

it("names the empty topic as the realm does", () => {
    const app = render_with_app(() => (
        <RecipientHeader
            message={make_channel_message({id: 1, topic: ""})}
            narrow={combined_feed}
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
    );
    expect(header.classList.contains("recipient-header-dm")).toBe(true);
    const link = header.querySelector("a")!;
    expect(link.textContent).toBe("You and King Hamlet, Othello, the Moor of Venice, Unknown user");
    expect(link.getAttribute("href")).toBe("#narrow/dm/8,12,99-group");
    expect(link.getAttribute("data-tooltip")).toBe(
        "Go to direct messages with King Hamlet, Othello, the Moor of Venice, Unknown user",
    );
});

it("marks bots and guests among the other people, live", () => {
    const app = render_with_app(() => (
        <RecipientHeader
            message={make_direct_message({id: 1, recipient_ids: [8, 11, 12]})}
            narrow={combined_feed}
        />
    ));
    const link = (): HTMLElement => app.container.querySelector("a.recipient-header-dm-label")!;
    expect(link().textContent).toBe("You and King Hamlet, Othello, the Moor of Venice");
    app.update((draft) => {
        draft.users[8]!.is_bot = true;
        draft.users[12]!.is_guest = true;
    });
    expect(link().textContent).toBe("You and King Hamlet Bot, Othello, the Moor of Venice Guest");
    app.update((draft) => {
        draft.realm.realm_enable_guest_user_indicator = false;
    });
    expect(link().textContent).toBe("You and King Hamlet Bot, Othello, the Moor of Venice");
    app.dispose();
});

it("says when the conversation is with yourself", () => {
    const header = render_header(make_direct_message({id: 1, recipient_ids: [11]}));
    expect(header.querySelector("a")!.textContent).toBe("Messages with yourself");
    expect(header.querySelector("a")!.getAttribute("href")).toBe("#narrow/dm/11-Iago");
    expect(header.querySelector("a")!.getAttribute("data-tooltip")).toBe(
        "Go to direct messages with yourself",
    );
});

function render_in_feed(
    message: Message,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): {
    header: HTMLElement;
    message_actions: MessageActions;
    notice: () => unknown;
    actions: ReturnType<typeof make_fake_actions>;
} {
    const state = options.state ?? make_app_state();
    state.messages[message.id] = message;
    // Everyone may move messages between topics.
    state.user_groups[15] = make_user_group({
        id: 15,
        name: "role:everyone",
        is_system_group: true,
        members: [11],
    });
    const actions = make_fake_actions();
    const all_actions = {...actions, ...options.actions};
    let message_actions: MessageActions | undefined;
    const app = render_with_app(
        () => {
            const [selected_id, set_selected_id] = createSignal<number | undefined>(undefined);
            message_actions = create_message_actions({
                narrow: combined_feed,
                state,
                actions: all_actions,
                selection: {selected_id, set_selected_id, read: vi.fn()},
                revealed_messages: {is_revealed: () => false},
            });
            return (
                <MessageActionsContext value={message_actions}>
                    <RecipientHeader message={message} narrow={combined_feed} />
                </MessageActionsContext>
            );
        },
        {state, actions: all_actions},
    );
    return {
        header: app.container.querySelector(".recipient-header")!,
        message_actions: message_actions!,
        // The header has the store, and the message actions its source.
        notice: () =>
            (hotkey_feedback(app.state).current() ?? hotkey_feedback(state).current())?.text,
        actions,
    };
}

it("opens the topic at the block's message, or at the selected one in it", () => {
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const state = make_app_state();
    state.messages[5] = make_channel_message({id: 5, stream_id: 9, topic: "LUNCH"});
    state.messages[6] = make_channel_message({id: 6, stream_id: 9, topic: "dinner"});
    const {header, message_actions} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
        {state},
    );
    const topic = header.querySelector<HTMLAnchorElement>("a.recipient-header-topic")!;
    topic.click();
    expect(take_opening_place(state, lunch, undefined)?.message_id).toBe(1);
    message_actions.select(5);
    flush();
    topic.click();
    expect(take_opening_place(state, lunch, undefined)?.message_id).toBe(5);
    message_actions.select(6);
    flush();
    topic.click();
    expect(take_opening_place(state, lunch, undefined)?.message_id).toBe(1);
    // A click that opens a new tab leaves the selection alone.
    topic.dispatchEvent(new MouseEvent("click", {bubbles: true, ctrlKey: true}));
    expect(take_opening_place(state, lunch, undefined)).toBeUndefined();
});

it("offers the topic's actions in a channel header", () => {
    const {header} = render_in_feed(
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
});

it("offers spectators no visibility policy, and to log in for the rest", () => {
    const {header} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch", timestamp: today}),
        {state: make_app_state({is_spectator: true})},
    );
    const labels = [
        ...header.querySelector(".recipient-header-controls")!.querySelectorAll(":scope > button"),
    ].map((button) => button.getAttribute("aria-label"));
    expect(labels).not.toContain("Notifications are based on your configuration for this channel.");
    expect(labels).toContain("Topic actions");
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
    expect(actions.calls).toEqual([["toggle_resolve_topic", 5, "lunch"]]);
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
    expect(actions.calls).toEqual([["toggle_resolve_topic", 5, "✔ lunch"]]);
});

it("offers the links that linkifiers make of the topic", () => {
    const {header} = render_in_feed(
        make_channel_message({
            id: 1,
            topic: "#D123 crash",
            topic_links: [{text: "#D123", url: "https://github.com/zulip/zulip-desktop/pull/123"}],
        }),
    );
    const link = header.querySelector<HTMLAnchorElement>("a.recipient-header-topic-link")!;
    expect(link.href).toBe("https://github.com/zulip/zulip-desktop/pull/123");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Open #D123");
});

it("never offers to resolve general chat", () => {
    const {header} = render_in_feed(make_channel_message({id: 5, stream_id: 9, topic: ""}));
    expect(header.querySelector(".recipient-header-resolve")).toBeNull();
});

it("keeps the topic menu, without the visibility policy, in an archived channel", () => {
    const state = make_app_state();
    const channel = state.channels[9]!;
    channel.is_archived = true;
    state.archived_channels[9] = channel;
    Reflect.deleteProperty(state.channels, 9);
    const {header} = render_in_feed(make_channel_message({id: 1, stream_id: 9, topic: "lunch"}), {
        state,
    });
    const labels = [
        ...header.querySelector(".recipient-header-controls")!.querySelectorAll("button"),
    ].map((button) => button.getAttribute("aria-label"));
    expect(labels).toEqual(["Copy link to topic", "Topic actions"]);
});

it("offers to resolve topics of a channel the user is not subscribed to", () => {
    const state = make_app_state();
    state.unsubscribed_channels[9] = state.channels[9]!;
    Reflect.deleteProperty(state.channels, 9);
    const {header} = render_in_feed(make_channel_message({id: 1, stream_id: 9, topic: "lunch"}), {
        state,
    });
    const labels = [
        ...header.querySelector(".recipient-header-controls")!.querySelectorAll("button"),
    ].map((button) => button.getAttribute("aria-label"));
    expect(labels).toEqual(["Mark as resolved", "Copy link to topic", "Topic actions"]);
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
    const {header, notice} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
    );
    header.querySelector<HTMLElement>(".recipient-header-copy-link")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
    expect(write_text).toHaveBeenCalledWith(
        expect.stringMatching(/\/#narrow\/channel\/9-Denmark\/topic\/lunch$/),
    );
    expect(notice()).toBe("Copied!");
});

it("changes the topic's visibility policy from the header", () => {
    const {header, actions} = render_in_feed(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
    );
    const button = header.querySelector<HTMLElement>(".visibility-policy-button")!;
    expect(button.dataset).toMatchObject({
        tooltip: "Configure topic notifications",
        tooltipNote: "Notifications are based on your configuration for #Denmark.",
    });
    button.click();
    flush();
    header.querySelector<HTMLButtonElement>(".popover-choice")!.click();
    flush();
    expect(actions.calls).toEqual([["set_topic_visibility_policy", 9, "lunch", "followed"]]);
});

it("marks a topic that the user follows, but not in its title, which has a button", () => {
    const message = make_channel_message({id: 1, stream_id: 9, topic: "lunch"});
    const [is_title, set_is_title] = createSignal(false);
    const app = render_with_app(() => (
        <RecipientHeader message={message} narrow={combined_feed} is_title={is_title()} />
    ));
    const mark = (): Element | null => app.container.querySelector(".recipient-header-followed");
    expect(mark()).toBeNull();
    app.update((draft) => {
        draft.user_topics = make_user_topics({9: {lunch: "followed"}});
    });
    expect(mark()!.getAttribute("aria-label")).toBe("You follow this topic.");
    expect(app.container.querySelector("a.recipient-header-topic")!.textContent).toBe("lunch");
    set_is_title(true);
    flush();
    expect(mark()).toBeNull();
    set_is_title(false);
    app.update((draft) => {
        // The user leaves the channel.
        draft.channels = {};
    });
    expect(mark()).toBeNull();
    app.dispose();
});

it("offers no topic actions in a direct message header", () => {
    const {header} = render_in_feed(make_direct_message({id: 1, recipient_ids: [8, 11]}));
    expect(header.querySelector(".recipient-header-controls")).toBeNull();
});

describe("renaming a topic in place", () => {
    async function settle(): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 0));
        flush();
    }

    function start_edit(header: HTMLElement): HTMLInputElement {
        header.querySelector<HTMLElement>(".recipient-header-edit-topic")!.click();
        flush();
        return header.querySelector<HTMLInputElement>(
            ":scope .recipient-header-topic-edit .topic-input",
        )!;
    }

    function type_topic(input: HTMLInputElement, value: string): void {
        input.value = value;
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    }

    function press(input: HTMLInputElement, key: string): void {
        input.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
        flush();
    }

    // The renames asked of the server; the field also loads the
    // channel's topics.
    function moves_of(actions: ReturnType<typeof make_fake_actions>): unknown[][] {
        return actions.calls
            .filter((call) => call[0] === "move_messages")
            .map((call) => call.slice(0, 3));
    }

    function confirm_dialog(): HTMLElement | null {
        return document.querySelector(".topic-edit-confirm");
    }

    const lunch = (): Message =>
        make_channel_message({id: 1, stream_id: 9, topic: "lunch", timestamp: today});

    it("puts the topic in a field in its place, and Escape cancels", async () => {
        const {header, message_actions, actions} = render_in_feed(lunch());
        const input = start_edit(header);
        expect(input.value).toBe("lunch");
        expect(input.getAttribute("aria-label")).toBe("New topic");
        expect(document.activeElement).toBe(input);
        expect(header.querySelector("a.recipient-header-topic")).toBeNull();
        expect(header.querySelector(".recipient-header-controls")).toBeNull();
        // The pencil renames in place, without the move dialog.
        expect(message_actions.moving()).toBeUndefined();
        type_topic(input, "dinner");
        press(input, "Escape");
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
        expect(header.querySelector("a.recipient-header-topic")!.textContent).toBe("lunch");
        await vi.waitFor(() => {
            expect(document.activeElement).toBe(
                header.querySelector(".recipient-header-edit-topic"),
            );
        });
        expect(moves_of(actions)).toEqual([]);
    });

    it("renames the whole topic on Enter, without notices", async () => {
        const {header, actions} = render_in_feed(lunch());
        const input = start_edit(header);
        type_topic(input, "  dinner ");
        press(input, "Enter");
        await settle();
        expect(moves_of(actions)).toEqual([
            [
                "move_messages",
                1,
                {
                    topic: "dinner",
                    stream_id: undefined,
                    propagate_mode: "change_all",
                    send_notification_to_old_thread: false,
                    send_notification_to_new_thread: false,
                },
            ],
        ]);
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
    });

    // The new name shows, and the field closes, before the answer.
    it("keeps a name that the server refuses, in every feed", async () => {
        const state = make_app_state();
        const move_messages: AppActions["move_messages"] = async (_id, _move, options) => {
            options?.on_echo?.();
            await Promise.resolve();
            throw new ApiError({msg: "Not now", code: "BAD_REQUEST", http_status: 400});
        };
        const {header, notice} = render_in_feed(lunch(), {
            state,
            actions: {move_messages},
        });
        const input = start_edit(header);
        type_topic(input, "dinner");
        press(input, "Enter");
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
        await settle();
        expect(notice()).toBe("Not now");
        expect(header.querySelector<HTMLInputElement>(".topic-input")!.value).toBe("dinner");

        const {header: other_header} = render_in_feed(lunch(), {state});
        expect(other_header.querySelector<HTMLInputElement>(".topic-input")!.value).toBe("dinner");
        other_header.querySelector<HTMLButtonElement>(".topic-edit-cancel")!.click();
        flush();
        expect(header.querySelector(".topic-input")).toBeNull();
        expect(other_header.querySelector(".topic-input")).toBeNull();
    });

    it("saves from the check button, and cancels from the X", async () => {
        const {header, actions} = render_in_feed(lunch());
        type_topic(start_edit(header), "dinner");
        header.querySelector<HTMLButtonElement>(".topic-edit-save")!.click();
        await settle();
        expect(moves_of(actions)).toHaveLength(1);
        type_topic(start_edit(header), "dinner");
        header.querySelector<HTMLButtonElement>(".topic-edit-cancel")!.click();
        flush();
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
        expect(moves_of(actions)).toHaveLength(1);
    });

    it("closes without a request when the topic is unchanged", async () => {
        const {header, actions} = render_in_feed(lunch());
        press(start_edit(header), "Enter");
        await settle();
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
        expect(moves_of(actions)).toEqual([]);
    });

    it("marks an empty topic where topics are required", async () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {header, actions} = render_in_feed(lunch(), {state});
        const input = start_edit(header);
        type_topic(input, " ");
        expect(header.querySelector<HTMLButtonElement>(".topic-edit-save")!.disabled).toBe(true);
        press(input, "Enter");
        await settle();
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(moves_of(actions)).toEqual([]);
        type_topic(input, "dinner");
        expect(input.getAttribute("aria-invalid")).toBeNull();
    });

    it("asks before merging into another topic", async () => {
        const state = make_app_state();
        state.topics[9] = [
            {topic: "lunch", max_message_id: 3},
            {topic: "dinner", max_message_id: 1},
        ];
        const {header, actions} = render_in_feed(lunch(), {state});
        const input = start_edit(header);
        type_topic(input, "dinner");
        press(input, "Enter");
        expect(confirm_dialog()!.querySelector(".dialog-title")!.textContent).toBe(
            "Merge with another topic?",
        );
        expect(confirm_dialog()!.querySelector(":scope .dialog-body p")!.textContent).toBe(
            "The topic dinner already exists in this channel. Are you sure you want to combine messages from these topics? This cannot be undone.",
        );
        expect(moves_of(actions)).toEqual([]);
        confirm_dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
        await settle();
        expect(moves_of(actions)).toEqual([
            ["move_messages", 1, expect.objectContaining({topic: "dinner"})],
        ]);
        expect(confirm_dialog()).toBeNull();
    });

    it("goes back to the field when the merge is cancelled", () => {
        const state = make_app_state();
        state.topics[9] = [
            {topic: "lunch", max_message_id: 3},
            {topic: "dinner", max_message_id: 1},
        ];
        const {header, actions} = render_in_feed(lunch(), {state});
        const input = start_edit(header);
        type_topic(input, "dinner");
        press(input, "Enter");
        press_esc_in_dialog(confirm_dialog()!);
        expect(confirm_dialog()).toBeNull();
        expect(header.querySelector(".recipient-header-topic-edit")).not.toBeNull();
        expect(document.activeElement).toBe(input);
        expect(moves_of(actions)).toEqual([]);
    });

    it("only renames to existing topics where new ones are not allowed", () => {
        const state = make_app_state();
        state.channels[9]!.can_create_topic_group = {direct_members: [], direct_subgroups: []};
        const {header} = render_in_feed(lunch(), {state});
        type_topic(start_edit(header), "dinner");
        const save = header.querySelector<HTMLButtonElement>(".topic-edit-save")!;
        expect(save.disabled).toBe(true);
        expect(save.dataset["tooltip"]).toBe(
            "You are not allowed to start new topics in this channel. Choose an existing topic from the typeahead.",
        );
    });

    it("offers to rename only the messages the user may still move", async () => {
        const moves: unknown[] = [];
        const {header} = render_in_feed(lunch(), {
            actions: {
                async move_messages(message_id, move) {
                    moves.push([message_id, move.propagate_mode, move.topic]);
                    await Promise.resolve();
                    if (moves.length === 1) {
                        throw new ApiError({
                            msg: "You only have permission to move the 2/5 most recent messages in this topic.",
                            code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
                            http_status: 400,
                            body: {
                                first_message_id_allowed_to_move: 4,
                                total_messages_allowed_to_move: 2,
                                total_messages_in_topic: 5,
                            },
                        });
                    }
                },
            },
        });
        const input = start_edit(header);
        type_topic(input, "dinner");
        press(input, "Enter");
        await settle();
        expect(confirm_dialog()!.querySelector(".dialog-title")!.textContent).toBe(
            "Move some messages?",
        );
        confirm_dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
        await settle();
        expect(moves).toEqual([
            [1, "change_all", "dinner"],
            [4, "change_later", "dinner"],
        ]);
        expect(confirm_dialog()).toBeNull();
        expect(header.querySelector(".recipient-header-topic-edit")).toBeNull();
    });

    it("tells of a failure, and keeps the field", async () => {
        const {header, notice} = render_in_feed(lunch(), {
            actions: {
                async move_messages() {
                    await Promise.resolve();
                    throw new ApiError({msg: "Nope", code: "BAD_REQUEST", http_status: 400});
                },
            },
        });
        const input = start_edit(header);
        type_topic(input, "dinner");
        press(input, "Enter");
        await settle();
        expect(notice()).toBe("Nope");
        expect(header.querySelector(".recipient-header-topic-edit")).not.toBeNull();
        expect(input.disabled).toBe(false);
    });
});

it("opens the user list from the pictures in a topic's title", () => {
    const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const message = make_channel_message({id: 1, stream_id: 9, topic: "lunch"});
    const state = make_app_state();
    state.messages[1] = message;
    state.narrows["topic:9:lunch"] = make_narrow_messages({message_ids: [1]});
    const open_user_list = vi.fn();
    const {container} = render_with_app(
        () => (
            <UserListContext value={() => open_user_list}>
                <RecipientHeader message={message} narrow={narrow} is_title={true} />
            </UserListContext>
        ),
        {state},
    );
    container.querySelector<HTMLElement>("button.conversation-people-pictures")!.click();
    expect(open_user_list).toHaveBeenCalledOnce();
});
