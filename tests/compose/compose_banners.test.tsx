import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {feed_end} from "../../src/message_feed/feed_end.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {field_with_files} from "../fixtures/message_files.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let cleanup: (() => void) | undefined;

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
    Object.defineProperty(document, "execCommand", {
        value: vi.fn(() => false),
        configurable: true,
    });
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    vi.useRealTimers();
});

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

// Iago (11) composes to Denmark (9), whose subscribers are Iago and
// King Hamlet (8).
function make_state(): AppState {
    const state = make_app_state({
        channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
    });
    state.user_groups[1] = make_user_group({id: 1, name: "Moors", members: [12]});
    state.realm.realm_can_add_subscribers_group = {direct_members: [11], direct_subgroups: []};
    return state;
}

function mount(
    narrow: Narrow,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): RenderedApp & {set_narrow: (narrow: Narrow) => void} {
    const [current_narrow, set_current_narrow] = createSignal<Narrow>(narrow);
    const app = render_with_app(() => <ComposeBox narrow={current_narrow()} />, {
        state: options.state ?? make_state(),
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    cleanup = app.dispose;
    app.container.querySelector<HTMLButtonElement>(".compose-reply-button")?.click();
    flush();
    return {
        ...app,
        set_narrow(next) {
            set_current_narrow(next);
            flush();
        },
    };
}

function textarea(app: RenderedApp): HTMLTextAreaElement {
    return app.container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
}

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function send(app: RenderedApp): void {
    textarea(app).dispatchEvent(
        new KeyboardEvent("keydown", {key: "Enter", ctrlKey: true, bubbles: true}),
    );
    flush();
}

function banners(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll(".compose-banner-text")].map(
        (banner) => banner.textContent,
    );
}

function banner(app: RenderedApp, kind: string): HTMLElement | null {
    return app.container.querySelector<HTMLElement>(`.compose-banner-${kind}`);
}

function click_button(app: RenderedApp, kind: string, label: string): void {
    const button = [
        ...(banner(app, kind)?.querySelectorAll<HTMLButtonElement>("button") ?? []),
    ].find((candidate) => (candidate.textContent || candidate.ariaLabel) === label);
    if (button === undefined) {
        throw new Error(`No ${label} button`);
    }
    button.click();
    flush();
}

function paste(field: HTMLTextAreaElement, text: string): Event {
    const event = new Event("paste", {bubbles: true, cancelable: true});
    Object.defineProperty(event, "clipboardData", {
        value: {files: [], getData: (format: string) => (format === "text" ? text : "")},
    });
    field.dispatchEvent(event);
    flush();
    return event;
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

describe("channel subscription banners", () => {
    it("asks to subscribe to the channel, until the user is", () => {
        const app = mount(lunch);
        type(textarea(app), "Hi");
        expect(banners(app)).toEqual([]);
        app.update((draft) => {
            const {color: _color, is_muted: _muted, pin_to_top: _pin, ...info} = draft.channels[9]!;
            draft.unsubscribed_channels[9] = info;
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(banners(app)).toEqual([
            "You're not subscribed to this channel. You will not be notified if other users reply to your message.",
        ]);
        expect(banner(app, "not-subscribed")?.getAttribute("role")).toBe("alert");
        // It cannot be closed.
        expect(banner(app, "not-subscribed")?.querySelector(".compose-banner-close")).toBeNull();
        send(app);
        expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([]);
        expect(app.container.querySelector(".compose-field-hint")).toBeNull();
        click_button(app, "not-subscribed", "Subscribe");
        expect(app.actions.calls).toContainEqual(["subscribe_to_channel", 9]);
        app.update((draft) => {
            draft.channels[9] = make_channel({stream_id: 9, name: "Denmark"});
            Reflect.deleteProperty(draft.unsubscribed_channels, 9);
        });
        expect(banners(app)).toEqual([]);
    });

    it("offers no subscription to a channel the user cannot join", () => {
        const state = make_state();
        state.unsubscribed_channels[9] = make_channel_info({
            stream_id: 9,
            name: "Denmark",
            invite_only: true,
        });
        Reflect.deleteProperty(state.channels, 9);
        state.channels[10] = make_channel({stream_id: 10, name: "Verona"});
        const app = mount({kind: "topic", channel_id: 10, topic: "x"}, {state});
        app.update((draft) => {
            Reflect.deleteProperty(draft.channels, 10);
            draft.unsubscribed_channels[10] = make_channel_info({
                stream_id: 10,
                name: "Verona",
                invite_only: true,
            });
        });
        expect(banner(app, "not-subscribed")?.querySelector("button")).toBeNull();
    });

    it("says that an archived channel does not exist", () => {
        const app = mount(lunch);
        type(textarea(app), "Hi");
        app.update((draft) => {
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(banners(app)).toEqual([
            "The channel #Denmark does not exist. Manage your subscriptions on your Channels page.",
        ]);
        expect(
            banner(app, "channel-does-not-exist")?.querySelector("a")?.getAttribute("href"),
        ).toBe("#channels/all");
        click_button(app, "channel-does-not-exist", "Dismiss");
        expect(banners(app)).toEqual([]);
        expect(document.activeElement).toBe(textarea(app));
        // Sending shows it again.
        send(app);
        expect(banners(app)).toHaveLength(1);
        expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([]);
    });
});

describe("mention warnings", () => {
    it("warns about a mentioned user who is not subscribed, and subscribes them", () => {
        const app = mount(lunch);
        type(textarea(app), "Hi @**Othello, the Moor of Venice**");
        expect(banners(app)).toEqual([
            "Othello, the Moor of Venice is not subscribed to this channel. They will not be notified unless you subscribe them.",
        ]);
        click_button(app, "recipient-not-subscribed", "Subscribe them");
        expect(app.actions.calls).toContainEqual(["subscribe_users_to_channel", 9, [12]]);
        app.update((draft) => {
            draft.channel_subscribers[9]!.subscribed[12] = true;
        });
        expect(banners(app)).toEqual([]);
    });

    it("says when the user may not subscribe others, and marks guests", () => {
        const state = make_state();
        state.realm.realm_can_add_subscribers_group = {direct_members: [], direct_subgroups: []};
        state.users[12] = make_user({user_id: 12, full_name: "Othello", is_guest: true});
        const app = mount(lunch, {state});
        type(textarea(app), "@**Othello**");
        expect(banners(app)).toEqual([
            "Othello (guest) is not subscribed to this channel. They will not be notified if you mention them.",
        ]);
        expect(banner(app, "recipient-not-subscribed")?.querySelectorAll("button")).toHaveLength(1);
    });

    it("fetches the subscribers it needs", () => {
        const state = make_state();
        state.channel_subscribers = {};
        const app = mount(lunch, {state});
        type(textarea(app), "@**King Hamlet**");
        expect(app.actions.calls).toContainEqual(["load_channel_subscribers", 9]);
        expect(banners(app)).toEqual([]);
    });

    it("forgets a warning whose mention is gone, and keeps a dismissed one away", () => {
        const app = mount(lunch);
        type(textarea(app), "@**Othello, the Moor of Venice**");
        expect(banners(app)).toHaveLength(1);
        type(textarea(app), "Hi");
        expect(banners(app)).toEqual([]);
        type(textarea(app), "@**Othello, the Moor of Venice**");
        click_button(app, "recipient-not-subscribed", "Dismiss");
        type(textarea(app), "@**Othello, the Moor of Venice** again");
        expect(banners(app)).toEqual([]);
    });

    it("warns about a group with no subscribed members", () => {
        const app = mount(lunch);
        type(textarea(app), "@*Moors* lunch?");
        expect(banners(app)).toEqual([
            "None of the members of Moors are subscribed to this channel.",
        ]);
    });

    it("warns about a link to a private channel", () => {
        const state = make_state();
        state.channels[10] = make_channel({stream_id: 10, name: "Verona", invite_only: true});
        state.channel_subscribers[10] = {status: "loaded", subscribed: {11: true}};
        const app = mount(lunch, {state});
        type(textarea(app), "See #**Verona>plans**");
        expect(banners(app)).toEqual([
            "Warning: Not all subscribers of #Denmark can view #Verona, a private channel.",
        ]);
    });

    it("warns about guests in a direct message", () => {
        const state = make_state();
        state.users[12] = make_user({user_id: 12, full_name: "Othello", is_guest: true});
        state.users[13] = make_user({user_id: 13, full_name: "Desdemona", is_guest: true});
        const app = mount({kind: "dm", user_ids: [12]}, {state});
        expect(banners(app)).toEqual(["Othello is a guest in this organization."]);
        app.set_narrow({kind: "dm", user_ids: [12, 13]});
        app.container.querySelector<HTMLButtonElement>(".compose-reply-button")?.click();
        flush();
        expect(banners(app)).toEqual(["Othello and Desdemona are guests in this organization."]);
    });
});

describe("resolved topic warning", () => {
    it("warns once there is a message, until dismissed", () => {
        const app = mount({kind: "topic", channel_id: 9, topic: "✔ lunch"});
        expect(banners(app)).toEqual([]);
        type(textarea(app), "Hi");
        expect(banners(app)).toEqual([
            "You are sending a message to a resolved topic. You can send as-is or unresolve the topic first.",
        ]);
        click_button(app, "topic-resolved", "Dismiss");
        type(textarea(app), "Hi there");
        expect(banners(app)).toEqual([]);
    });

    function state_allowing_resolving(user_id: number): AppState {
        const state = make_state();
        state.realm.realm_can_resolve_topics_group = {
            direct_members: [user_id],
            direct_subgroups: [],
        };
        return state;
    }

    const resolved_lunch: Narrow = {kind: "topic", channel_id: 9, topic: "✔ lunch"};

    it("offers to unresolve the topic, to those who may", async () => {
        const app = mount(resolved_lunch, {state: state_allowing_resolving(11)});
        type(textarea(app), "Hi");
        click_button(app, "topic-resolved", "Unresolve topic");
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_resolve_topic", 1, "✔ lunch"]);
        cleanup?.();

        const other_app = mount(resolved_lunch, {state: state_allowing_resolving(8)});
        type(textarea(other_app), "Hi");
        expect(banner(other_app, "topic-resolved")!.textContent).not.toContain("Unresolve topic");
    });

    it("only renames the topic in the box while it has no messages", async () => {
        const app = mount(resolved_lunch, {
            state: state_allowing_resolving(11),
            actions: {
                async get_topic_message_id() {
                    await Promise.resolve();
                    return undefined;
                },
            },
        });
        type(textarea(app), "Hi");
        click_button(app, "topic-resolved", "Unresolve topic");
        await settle();
        expect(banners(app)).toEqual([]);
        expect(compose_controller(app.state).snapshot().recipient).toMatchObject({topic: "lunch"});
        // The open view goes along.
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
    });
});

describe("moved topic banner", () => {
    it("says that the message now goes to the topic's new place", () => {
        const app = mount(lunch);
        type(textarea(app), "Hungry");
        compose_controller(app.state).follow_move({
            message_ids: [1],
            from: {stream_id: 9, topic: "lunch"},
            to: {stream_id: 9, topic: "dinner"},
            propagate_mode: "change_all",
            user_id: 8,
        });
        flush();
        const banner = app.container.querySelector(".compose-banner-topic-moved")!;
        expect(banner.querySelector(".compose-banner-text")!.textContent).toBe(
            "The topic you were composing to (#Denmark > lunch) was moved, and the destination for your message has been updated to its new location.",
        );
        expect(banner.querySelector("a")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/lunch",
        );
        banner.querySelector<HTMLButtonElement>(".compose-banner-close")!.click();
        flush();
        expect(app.container.querySelector(".compose-banner-topic-moved")).toBeNull();
    });
});

describe("wildcard mention banners", () => {
    function large_channel_state(can_mention: boolean): AppState {
        const state = make_state();
        state.channels[9] = make_channel({stream_id: 9, name: "Denmark", subscriber_count: 20});
        state.realm.realm_can_mention_many_users_group = {
            direct_members: can_mention ? [11] : [],
            direct_subgroups: [],
        };
        return state;
    }

    it("asks to confirm notifying a large channel", () => {
        const app = mount(lunch, {state: large_channel_state(true)});
        type(textarea(app), "@**all** lunch?");
        send(app);
        expect(banners(app)).toEqual([
            "Are you sure you want to send @-mention notifications to the 20 users subscribed to #Denmark? If not, please edit your message to remove the @all mention.",
        ]);
        expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([]);
        click_button(app, "wildcard-warning", "Yes, send");
        expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([
            ["send_message", {kind: "channel", channel_id: 9, topic: "lunch"}, "@**all** lunch?"],
        ]);
        expect(banners(app)).toEqual([]);
    });

    it("drops the confirmation when the message changes", () => {
        const app = mount(lunch, {state: large_channel_state(true)});
        type(textarea(app), "@**all** lunch?");
        send(app);
        type(textarea(app), "lunch?");
        expect(banners(app)).toEqual([]);
    });

    it("refuses without the permission", () => {
        const app = mount(lunch, {state: large_channel_state(false)});
        type(textarea(app), "@**everyone** lunch?");
        send(app);
        expect(banners(app)).toEqual([
            "You do not have permission to use @everyone mentions in this channel.",
        ]);
        click_button(app, "wildcard-not-allowed", "Dismiss");
        expect(banners(app)).toEqual([]);
    });

    it("hides warnings while an error shows", () => {
        const app = mount(lunch, {state: large_channel_state(false)});
        type(textarea(app), "@**everyone** @**Othello, the Moor of Venice**");
        expect(banners(app)).toHaveLength(1);
        send(app);
        expect(banners(app)).toEqual([
            "You do not have permission to use @everyone mentions in this channel.",
        ]);
    });
});

describe("long paste", () => {
    it("offers to turn long pasted text into a file", async () => {
        const app = mount(lunch);
        const field = textarea(app);
        type(field, "See ");
        field.setSelectionRange(4, 4);
        const text = "x".repeat(2500);
        const event = paste(field, text);
        expect(event.defaultPrevented).toBe(false);
        // The browser pastes.
        type(field, `See ${text}`);
        await settle();
        expect(banners(app)).toEqual(["Do you want to convert the pasted text into a file?"]);
        click_button(app, "long-paste", "Yes, convert");
        expect(field_with_files(app.container)).toBe("See \n‹PastedText.txt›\n");
        expect(app.actions.calls).toContainEqual(["upload_file", "PastedText.txt"]);
        expect(banners(app)).toEqual([]);
    });

    it("asks before pasting very long text", async () => {
        const app = mount(lunch);
        const field = textarea(app);
        type(field, "See ");
        field.setSelectionRange(4, 4);
        const text = "y".repeat(6000);
        expect(paste(field, text).defaultPrevented).toBe(true);
        await settle();
        expect(banners(app)).toEqual(["Paste text directly or convert to a file?"]);
        expect(document.activeElement?.textContent).toBe("Paste");
        click_button(app, "long-paste", "Paste");
        expect(field.value).toBe(`See ${text}`);
        expect(banners(app)).toEqual([]);
    });

    it("goes away with the next edit, and ignores short pastes", async () => {
        const app = mount(lunch);
        const field = textarea(app);
        paste(field, "short");
        paste(field, "z".repeat(3000));
        type(field, "z".repeat(3000));
        await settle();
        expect(banners(app)).toHaveLength(1);
        type(field, `${"z".repeat(3000)}!`);
        expect(banners(app)).toEqual([]);
    });
});

describe("notices after sending", () => {
    it("says that sending followed the topic, once", async () => {
        const state = make_state();
        state.one_time_notices = {visibility_policy_banner: true};
        const app = mount(lunch, {
            state,
            actions: {
                async send_message(_to, _content, options) {
                    await Promise.resolve();
                    options?.on_sent?.({
                        message_id: 42,
                        automatic_new_visibility_policy: "followed",
                    });
                },
            },
        });
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(banners(app)).toEqual(["Now following #Denmark > lunch."]);
        expect(
            banner(app, "automatic-new-visibility-policy")
                ?.querySelector("a")
                ?.getAttribute("href"),
        ).toBe("#narrow/channel/9-Denmark/topic/lunch");
        click_button(app, "automatic-new-visibility-policy", "Got it");
        expect(banners(app)).toEqual([]);
        expect(app.actions.calls).toContainEqual([
            "mark_one_time_notice_as_read",
            "visibility_policy_banner",
        ]);
    });

    it("offers to unmute a muted topic, until it is unmuted", async () => {
        const state = make_state();
        state.user_topics = make_user_topics({9: {lunch: "muted"}});
        const app = mount(lunch, {
            state,
            actions: {
                async send_message(_to, _content, options) {
                    await Promise.resolve();
                    options?.on_sent?.({
                        message_id: 42,
                        automatic_new_visibility_policy: undefined,
                    });
                },
                async set_topic_visibility_policy(channel_id, topic, policy) {
                    app.actions.calls.push([
                        "set_topic_visibility_policy",
                        channel_id,
                        topic,
                        policy,
                    ]);
                    await Promise.resolve();
                },
            },
        });
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(banners(app)).toEqual([
            "Your message was sent to a topic you have muted. You will not receive notifications about new messages.",
        ]);
        click_button(app, "unmute", "Unmute topic");
        expect(app.actions.calls).toContainEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            "unmuted",
        ]);
        app.update((draft) => {
            draft.user_topics = make_user_topics({9: {lunch: "unmuted"}});
        });
        expect(banners(app)).toEqual([]);
    });

    it("shows a toast for a message sent outside the view", async () => {
        vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
        const state = make_state();
        state.user_settings.web_navigate_to_sent_message = false;
        const app: RenderedApp = mount(lunch, {
            state,
            actions: {
                async send_message(to, _content, options) {
                    await Promise.resolve();
                    app.update((draft) => {
                        draft.messages[42] = make_channel_message({
                            id: 42,
                            sender_id: 11,
                            stream_id: 9,
                            topic: to.kind === "channel" ? to.topic : "",
                        });
                    });
                    options?.on_sent?.({
                        message_id: 42,
                        automatic_new_visibility_policy: undefined,
                    });
                },
            },
        });
        const toast = (): HTMLElement | null => document.querySelector(".compose-sent-toast");
        const topic = app.container.querySelector<HTMLInputElement>(".topic-input")!;
        type(topic, "plans");
        type(textarea(app), "Hi");
        send(app);
        await vi.advanceTimersByTimeAsync(0);
        flush();
        expect(toast()?.textContent).toBe("Message sent to #Denmark › plansGo to conversation");
        expect(toast()?.querySelector("a")?.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/plans/near/42",
        );
        // It stays while hovered.
        toast()!.dispatchEvent(new Event("pointerenter"));
        flush();
        await vi.advanceTimersByTimeAsync(6000);
        flush();
        expect(toast()).not.toBeNull();
        toast()!.dispatchEvent(new Event("pointerleave"));
        flush();
        await vi.advanceTimersByTimeAsync(5000);
        flush();
        expect(toast()).toBeNull();
    });

    // Sends a message that the feed has by the time the server replies.
    function sends_message_42(app: () => RenderedApp): Partial<AppActions> {
        return {
            async send_message(to, _content, options) {
                await Promise.resolve();
                app().update((draft) => {
                    draft.messages[42] = make_channel_message({
                        id: 42,
                        sender_id: 11,
                        stream_id: 9,
                        topic: to.kind === "channel" ? to.topic : "",
                    });
                });
                options?.on_sent?.({
                    message_id: 42,
                    automatic_new_visibility_policy: undefined,
                });
            },
        };
    }

    it("offers to scroll down to a sent message below the screen", async () => {
        vi.useFakeTimers();
        const app: RenderedApp = mount(lunch, {actions: sends_message_42(() => app)});
        const [above_end, set_above_end] = createSignal(true);
        const scroll_to_end = vi.fn();
        const unregister = feed_end(app.state).register({
            is_above_end: above_end,
            scroll_to_end,
            offers_next_conversation: () => false,
        });
        flush();
        const toast = (): HTMLElement | null => document.querySelector(".compose-sent-toast");
        const send_text = async (): Promise<void> => {
            type(textarea(app), "Hi");
            send(app);
            await vi.advanceTimersByTimeAsync(0);
            flush();
        };
        await send_text();
        expect(toast()?.textContent).toBe("Sent! Scroll down to view your message.Scroll down");
        toast()!.querySelector("button")!.click();
        flush();
        expect(scroll_to_end).toHaveBeenCalledOnce();
        expect(toast()).toBeNull();

        // Scrolling there by hand does as well, even with the pointer
        // on it.
        await send_text();
        toast()!.dispatchEvent(new Event("pointerenter"));
        set_above_end(false);
        flush();
        expect(toast()).toBeNull();

        // The next one goes away by itself.
        set_above_end(true);
        await send_text();
        expect(toast()).not.toBeNull();
        await vi.advanceTimersByTimeAsync(5000);
        flush();
        expect(toast()).toBeNull();
        set_above_end(false);

        // A message in view needs no notice.
        await send_text();
        expect(toast()).toBeNull();
        unregister();
    });

    it("asks the server whether a message sent from a search is in it", async () => {
        vi.useFakeTimers();
        const search: Narrow = {
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "topic", operand: "lunch", negated: false},
                {operator: "search", operand: "soup", negated: false},
            ],
        };
        const check_narrow_matches = vi.fn<AppActions["check_narrow_matches"]>();
        const state = make_state();
        state.user_settings.web_navigate_to_sent_message = false;
        const app: ReturnType<typeof mount> = mount(search, {
            state,
            actions: {...sends_message_42(() => app), check_narrow_matches},
        });
        const toast = (): HTMLElement | null => document.querySelector(".compose-sent-toast");
        const send_text = async (): Promise<void> => {
            type(textarea(app), "Hi");
            send(app);
            await vi.advanceTimersByTimeAsync(0);
            flush();
        };
        check_narrow_matches.mockResolvedValue(new Set([42]));
        await send_text();
        expect(check_narrow_matches).toHaveBeenCalledWith(narrow_key(search), [42]);
        expect(toast()).toBeNull();

        check_narrow_matches.mockRejectedValueOnce(new Error("offline"));
        await send_text();
        expect(toast()).toBeNull();

        check_narrow_matches.mockResolvedValue(new Set());
        await send_text();
        expect(toast()?.textContent).toBe("Message sent to #Denmark › lunchGo to conversation");

        // The answer comes after the user has moved on.
        check_narrow_matches.mockImplementationOnce(async () => {
            await Promise.resolve();
            app.set_narrow(lunch);
            return new Set<number>();
        });
        await send_text();
        expect(toast()).toBeNull();
    });

    it("moves to a message sent outside the conversation, as the setting asks", async () => {
        window.location.hash = "#narrow/channel/9-Denmark/topic/lunch";
        const send_to = (topic: string, narrow: Narrow): RenderedApp => {
            const app: RenderedApp = mount(narrow, {
                actions: {
                    async send_message(_to, _content, options) {
                        await Promise.resolve();
                        app.update((draft) => {
                            draft.messages[42] = make_channel_message({
                                id: 42,
                                sender_id: 11,
                                stream_id: 9,
                                topic,
                            });
                        });
                        options?.on_sent?.({
                            message_id: 42,
                            automatic_new_visibility_policy: undefined,
                        });
                    },
                },
            });
            return app;
        };
        // In its own conversation, the view stays.
        let app = send_to("lunch", lunch);
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        app.dispose();
        // In the channel's feed, which is not a conversation, the
        // view moves to the conversation, without a toast.
        app = send_to("lunch", {kind: "channel", channel_id: 9});
        type(app.container.querySelector<HTMLInputElement>(".topic-input")!, "lunch");
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch/near/42");
        expect(document.querySelector(".compose-sent-toast")).toBeNull();
        window.location.hash = "";
    });

    it("says once how to go back after moving to the conversation", async () => {
        const state = make_state();
        state.one_time_notices = {jump_to_conversation_banner: true};
        const app = mount(
            {kind: "channel", channel_id: 9},
            {
                state,
                actions: {
                    async send_message(_to, _content, options) {
                        await Promise.resolve();
                        options?.on_sent?.({
                            message_id: 42,
                            automatic_new_visibility_policy: undefined,
                        });
                    },
                },
            },
        );
        type(app.container.querySelector<HTMLInputElement>(".topic-input")!, "lunch");
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(banners(app)).toEqual([]);
        app.set_narrow(lunch);
        expect(banners(app)).toEqual([
            "Viewing the conversation where you sent your message. To go back, use the back button in your browser or desktop app.",
        ]);
        // It belongs to that conversation.
        app.set_narrow({kind: "topic", channel_id: 9, topic: "dinner"});
        expect(banners(app)).toEqual([]);
        app.set_narrow(lunch);
        click_button(app, "jumped-to-conversation", "Got it");
        expect(banners(app)).toEqual([]);
        expect(app.actions.calls).toContainEqual([
            "mark_one_time_notice_as_read",
            "jump_to_conversation_banner",
        ]);
        window.location.hash = "";
    });

    it("explains once why messages fade", () => {
        const state = make_feed_state(lunch, [make_channel_message({id: 1, topic: "lunch"})], {
            state: make_state(),
        });
        state.one_time_notices = {
            interleaved_view_messages_fading: true,
            non_interleaved_view_messages_fading: true,
        };
        const app = mount(lunch, {state});
        expect(banners(app)).toEqual([]);
        type(app.container.querySelector<HTMLInputElement>(".topic-input")!, "dinner");
        expect(banners(app)).toEqual([
            "Messages in your view are faded to remind you that you are viewing a different conversation from the one you are composing to.",
        ]);
        click_button(app, "messages-faded", "Got it");
        expect(banners(app)).toEqual([]);
        expect(app.actions.calls).toContainEqual([
            "mark_one_time_notice_as_read",
            "non_interleaved_view_messages_fading",
        ]);
    });

    it("shows no toast for a message in the view", async () => {
        const app: RenderedApp = mount(lunch, {
            actions: {
                async send_message(_to, _content, options) {
                    await Promise.resolve();
                    app.update((draft) => {
                        draft.messages[42] = make_channel_message({
                            id: 42,
                            sender_id: 11,
                            stream_id: 9,
                            topic: "lunch",
                        });
                    });
                    options?.on_sent?.({
                        message_id: 42,
                        automatic_new_visibility_policy: undefined,
                    });
                },
            },
        });
        type(textarea(app), "Hi");
        send(app);
        await settle();
        expect(document.querySelector(".compose-sent-toast")).toBeNull();
    });
});

describe("replying in a search", () => {
    const starred: Narrow = {kind: "starred"};
    const text = "This conversation may have additional messages not shown in this view.";

    function reply_in(narrow: Narrow): ReturnType<typeof mount> {
        const state = make_state();
        const app = mount(narrow, {state});
        compose_controller(app.state).start(
            {message_type: "channel", trigger: "message_reply", channel_id: 9, topic: "lunch"},
            narrow,
        );
        flush();
        return app;
    }

    it("warns that the conversation may have more messages, and goes there", () => {
        const app = reply_in(starred);
        expect(banners(app)).toEqual([text]);
        click_button(app, "partial-conversation", "Go to conversation");
        expect(window.location.hash).toContain("/topic/lunch");
        app.set_narrow(lunch);
        expect(banners(app)).toEqual([]);
        expect(compose_controller(app.state).is_open()).toBe(true);
    });

    it("says nothing where the conversation is complete", () => {
        expect(banners(reply_in({kind: "combined_feed"}))).toEqual([]);
    });

    it("says nothing for a new message", () => {
        expect(banners(mount(starred))).toEqual([]);
    });
});
