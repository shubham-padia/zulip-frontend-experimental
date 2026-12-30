import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {forget_propagate_modes} from "../../src/message_actions/message_move.ts";
import {MoveForm} from "../../src/message_actions/move_messages_dialog.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppActions, AppState, ChannelMessage} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

// Messages 1 to 3 of Denmark > lunch, loaded in a view of the topic,
// sent a minute ago. Iago (11) is a member.
function make_state(): AppState {
    const now = Math.floor(Date.now() / 1000);
    const base = make_app_state({
        user_groups: {
            14: make_user_group({id: 14, name: "role:members", members: [8, 11]}),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
        unsubscribed_channels: {20: make_channel_info({stream_id: 20, name: "Rome"})},
    });
    return make_feed_state(
        topic_narrow,
        [1, 2, 3].map((id) => make_channel_message({id, sender_id: 8, timestamp: now - 60})),
        {state: base},
    );
}

type Rendered = RenderedApp & {
    closed: () => boolean;
    dialog: () => HTMLElement;
};

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

async function render_form(
    options: {
        state?: AppState;
        message_id?: number | undefined;
        only_topic_edit?: boolean;
        narrow?: Narrow | undefined;
        actions?: Partial<AppActions>;
    } = {},
): Promise<Rendered> {
    const state = options.state ?? make_state();
    let closed = false;
    const message_id = "message_id" in options ? options.message_id : 2;
    const found = message_id === undefined ? undefined : state.messages[message_id];
    const message: ChannelMessage | undefined = found?.type === "stream" ? found : undefined;
    const app = render_with_app(
        () => (
            <MoveForm
                from={{stream_id: 9, topic: "lunch"}}
                message={message}
                only_topic_edit={options.only_topic_edit ?? false}
                narrow={"narrow" in options ? options.narrow : topic_narrow}
                on_close={() => {
                    closed = true;
                }}
            />
        ),
        {state, actions: options.actions ?? {}},
    );
    await settle();
    return {
        ...app,
        closed: () => closed,
        dialog: () => app.container.querySelector<HTMLElement>(".message-move-dialog")!,
    };
}

function text_of(app: Rendered, selector: string): string | undefined {
    return app.dialog().querySelector(selector)?.textContent ?? undefined;
}

function select(app: Rendered): HTMLSelectElement {
    return app.dialog().querySelector<HTMLSelectElement>(".message-move-select")!;
}

function confirm_button(app: Rendered): HTMLButtonElement {
    return app.dialog().querySelector<HTMLButtonElement>(".dialog-submit")!;
}

function topic_input(app: Rendered): HTMLInputElement {
    return app.dialog().querySelector<HTMLInputElement>(".topic-input")!;
}

function type_topic(app: Rendered, value: string): void {
    const input = topic_input(app);
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function choose_mode(app: Rendered, value: string): void {
    select(app).value = value;
    select(app).dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function pick_channel(app: Rendered, name: string): void {
    const option = [...app.dialog().querySelectorAll<HTMLElement>("[role=option]")].find(
        (element) => element.textContent.includes(name),
    );
    option!.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, cancelable: true}));
    option!.click();
    flush();
}

beforeEach(() => {
    stub_popover_api();
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    forget_propagate_modes();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

describe("which messages move", () => {
    it("splits the topic from a message in its middle", async () => {
        const app = await render_form();
        expect(text_of(app, ".dialog-title")).toBe("Move messages from “lunch”");
        expect(select(app).value).toBe("change_later");
        expect(text_of(app, ".message-move-count")).toBe("2 messages will be moved.");
        choose_mode(app, "change_all");
        expect(text_of(app, ".message-move-count")).toBe("3 messages will be moved.");
        choose_mode(app, "change_one");
        expect(text_of(app, ".message-move-count")).toBe("1 message will be moved.");
        app.dispose();
    });

    it("moves the whole topic from its first message, and only the last one", async () => {
        const first = await render_form({message_id: 1});
        expect(select(first).value).toBe("change_all");
        first.dispose();
        const last = await render_form({message_id: 3});
        expect(select(last).value).toBe("change_one");
        last.dispose();
    });

    it("asks the server where the message is outside a view of its topic", async () => {
        const app = await render_form({
            narrow: {kind: "starred"},
            actions: {
                async get_topic_placement() {
                    await Promise.resolve();
                    return {is_oldest: true, is_newest: false};
                },
            },
        });
        expect(select(app).value).toBe("change_all");
        // Only a view of the topic or its channel knows them all.
        expect(text_of(app, ".message-move-count")).toBe("At least 3 messages will be moved.");
        app.dispose();
    });

    it("waits for the server's answer", async () => {
        const app = await render_form({
            narrow: {kind: "starred"},
            actions: {
                get_topic_placement: async () =>
                    new Promise(() => {
                        // Never answers.
                    }),
            },
        });
        expect(select(app).disabled).toBe(true);
        type_topic(app, "dinner");
        expect(confirm_button(app).disabled).toBe(true);
        app.dispose();
    });

    it("remembers that the user moved only one message of the topic", async () => {
        const app = await render_form({message_id: 1});
        choose_mode(app, "change_one");
        app.dispose();
        const again = await render_form({message_id: 1});
        expect(select(again).value).toBe("change_one");
        again.dispose();
    });
});

describe("the destination", () => {
    it("moves the messages, and remembers the notices the user chose", async () => {
        const app = await render_form();
        expect(confirm_button(app).disabled).toBe(true);
        type_topic(app, "dinner");
        app.dialog().querySelector<HTMLInputElement>(".message-move-notify-old")!.click();
        flush();
        confirm_button(app).click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "move_messages",
            2,
            {
                topic: "dinner",
                stream_id: undefined,
                propagate_mode: "change_later",
                send_notification_to_old_thread: true,
                send_notification_to_new_thread: true,
            },
        ]);
        expect(app.closed()).toBe(true);
        app.dispose();
        const again = await render_form();
        expect(
            again.dialog().querySelector<HTMLInputElement>(".message-move-notify-old")!.checked,
        ).toBe(true);
        again.dispose();
    });

    it("tells the user where a single message went", async () => {
        const app = await render_form({message_id: 3});
        type_topic(app, "dinner");
        confirm_button(app).click();
        await settle();
        const notice = hotkey_feedback(app.state).current();
        // The text says it all.
        expect(notice?.title).toBeUndefined();
        const {container, dispose} = render_with_app(
            () => <>{typeof notice?.text === "function" ? notice.text() : undefined}</>,
            {state: app.state, actions: {}},
        );
        expect(container.textContent).toBe("Message moved to #Denmark › dinner.");
        expect(container.querySelector("a")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/dinner",
        );
        dispose();
        app.dispose();
    });

    it("lists the channels the user is not subscribed to, and names the chosen one", async () => {
        const app = await render_form();
        expect(text_of(app, ".message-move-chosen-channel-name")).toBe("Denmark");
        expect(app.dialog().querySelector("[aria-selected=true]")).toBeNull();
        pick_channel(app, "Rome");
        expect(text_of(app, ".message-move-chosen-channel-name")).toBe("Rome");
        expect(text_of(app, "[aria-selected=true]")).toContain("Rome");
        expect(app.actions.calls).toContainEqual(["fetch_channel_topic_names", 20]);
        expect(confirm_button(app).disabled).toBe(false);
        confirm_button(app).click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "move_messages",
            2,
            expect.objectContaining({
                topic: "lunch",
                stream_id: 20,
                propagate_mode: "change_later",
            }),
        ]);
        app.dispose();
    });

    it("warns before merging into an existing topic", async () => {
        const state = make_state();
        state.topics[9] = [
            {topic: "lunch", max_message_id: 3},
            {topic: "Dinner", max_message_id: 1},
        ];
        const app = await render_form({state});
        expect(app.dialog().querySelector(".field-note")).toBeNull();
        type_topic(app, "dinner");
        expect(text_of(app, ".field-note-text")).toContain("already exists");
        // A screen reader reads it with the field, which is fine as it is.
        expect(topic_input(app).getAttribute("aria-describedby")).toBe(
            app.dialog().querySelector(".field-note-text")!.id,
        );
        expect(topic_input(app).hasAttribute("aria-invalid")).toBe(false);
        choose_mode(app, "change_one");
        expect(app.dialog().querySelector(".field-note")).toBeNull();
        app.dispose();
    });

    it("needs an existing topic where the user may not start one", async () => {
        const state = make_state();
        state.channels[9]!.can_create_topic_group = {direct_members: [], direct_subgroups: []};
        const app = await render_form({state});
        type_topic(app, "dinner");
        expect(text_of(app, ".field-note-text")).toContain("not allowed to start new topics");
        expect(confirm_button(app).disabled).toBe(true);
        app.dispose();
    });

    it("needs a topic where the channel has no general chat", async () => {
        const state = make_state();
        state.channels[9]!.topics_policy = "disable_empty_topic";
        const app = await render_form({state});
        type_topic(app, "");
        expect(topic_input(app).placeholder).toBe("Topic");
        expect(confirm_button(app).disabled).toBe(true);
        expect(text_of(app, ".field-note-text")).toBe(
            "Sending messages to the general chat topic is not allowed in this channel.",
        );
        expect(topic_input(app).getAttribute("aria-invalid")).toBe("true");
        app.dispose();
        const allowed = await render_form();
        type_topic(allowed, "");
        expect(topic_input(allowed).placeholder).toBe("general chat");
        expect(confirm_button(allowed).disabled).toBe(false);
        allowed.dispose();
    });

    it("moves to general chat in a channel of general chat only", async () => {
        const state = make_state();
        state.unsubscribed_channels[20]!.topics_policy = "empty_topic_only";
        const app = await render_form({state});
        pick_channel(app, "Rome");
        expect(topic_input(app).disabled).toBe(true);
        confirm_button(app).click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "move_messages",
            2,
            expect.objectContaining({topic: "", stream_id: 20}),
        ]);
        app.dispose();
    });

    it("moves to general chat that is there, where the user may not start topics", async () => {
        const state = make_state();
        state.unsubscribed_channels[20]!.topics_policy = "empty_topic_only";
        state.unsubscribed_channels[20]!.can_create_topic_group = {
            direct_members: [],
            direct_subgroups: [],
        };
        const render_with_topics = async (topics: string[]): Promise<Rendered> => {
            const app = await render_form({
                state,
                actions: {
                    async fetch_channel_topic_names() {
                        await Promise.resolve();
                        return topics;
                    },
                },
            });
            pick_channel(app, "Rome");
            await settle();
            return app;
        };
        const app = await render_with_topics([""]);
        expect(topic_input(app).placeholder).toBe("general chat");
        expect(confirm_button(app).disabled).toBe(false);
        app.dispose();
        const empty = await render_with_topics([]);
        expect(confirm_button(empty).disabled).toBe(true);
        expect(text_of(empty, ".field-note-text")).toContain("not allowed to start new topics");
        empty.dispose();
    });

    it("focuses the topic after choosing a channel, or the filter if it is fixed", async () => {
        const state = make_state();
        state.unsubscribed_channels[20]!.topics_policy = "empty_topic_only";
        const app = await render_form({state});
        expect(document.activeElement).toBe(topic_input(app));
        pick_channel(app, "Rome");
        expect(document.activeElement?.getAttribute("role")).toBe("combobox");
        pick_channel(app, "Denmark");
        expect(document.activeElement).toBe(topic_input(app));
        app.dispose();
    });

    it("needs another channel when someone archives the chosen one", async () => {
        const app = await render_form();
        pick_channel(app, "Rome");
        expect(confirm_button(app).disabled).toBe(false);
        app.update((draft) => {
            draft.archived_channels[20] = draft.unsubscribed_channels[20]!;
            delete draft.unsubscribed_channels[20];
        });
        expect(text_of(app, ".dialog-error")).toBe(
            "This channel is no longer available. Choose another one.",
        );
        expect(confirm_button(app).disabled).toBe(true);
        app.dispose();
    });

    it("keeps the topic where the user may not rename it", async () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_topics_group = {
            direct_members: [],
            direct_subgroups: [],
        };
        const app = await render_form({state});
        expect(topic_input(app).disabled).toBe(true);
        expect(confirm_button(app).disabled).toBe(true);
        app.dispose();
    });

    it("offers no other channel where the user may not move messages there", async () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_channels_group = {
            direct_members: [],
            direct_subgroups: [],
        };
        const app = await render_form({state});
        expect(app.dialog().querySelector("[role=option]")).toBeNull();
        expect(text_of(app, ".channel-choice-name")).toBe("Denmark");
        expect(text_of(app, ".message-move-channel-reason")).toContain("do not have permission");
        type_topic(app, "dinner");
        expect(confirm_button(app).disabled).toBe(false);
        app.dispose();
    });

    it("renames a topic without offering other channels", async () => {
        const app = await render_form({message_id: undefined, only_topic_edit: true});
        expect(text_of(app, ".dialog-title")).toBe("Rename “lunch”");
        expect(app.dialog().querySelector(".channel-choice-list")).toBeNull();
        expect(app.dialog().querySelector(".message-move-select")).toBeNull();
        type_topic(app, "dinner");
        confirm_button(app).click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "move_messages",
            1,
            expect.objectContaining({topic: "dinner", propagate_mode: "change_all"}),
        ]);
        app.dispose();
    });

    it("says so when the topic has no messages left", async () => {
        const app = await render_form({
            message_id: undefined,
            actions: {
                async get_topic_message_id() {
                    await Promise.resolve();
                    return undefined;
                },
            },
        });
        type_topic(app, "dinner");
        confirm_button(app).click();
        await settle();
        expect(text_of(app, ".dialog-error")).toBe("There are no messages to move.");
        app.dispose();
    });
});

describe("time limits", () => {
    const limit_error = new ApiError({
        msg: "You only have permission to move the 2/5 most recent messages in this topic.",
        code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
        http_status: 400,
        body: {
            first_message_id_allowed_to_move: 2,
            total_messages_allowed_to_move: 2,
            total_messages_in_topic: 5,
        },
    });

    it("offers to move the messages the user may still move", async () => {
        const moves: unknown[] = [];
        const app = await render_form({
            message_id: 1,
            actions: {
                async move_messages(message_id, move) {
                    moves.push([message_id, move.propagate_mode]);
                    await Promise.resolve();
                    if (moves.length === 1) {
                        throw limit_error;
                    }
                },
            },
        });
        type_topic(app, "dinner");
        confirm_button(app).click();
        await settle();
        expect(text_of(app, ".dialog-title")).toBe("Move some messages?");
        expect(
            [...app.dialog().querySelectorAll(":scope .dialog-body p")].map((p) => p.textContent),
        ).toEqual([
            "You do not have permission to move some of the messages in this topic. Contact a moderator to move all messages.",
            "Do you still want to move the latest 2 messages?",
            "3 messages will remain in the current topic.",
        ]);
        confirm_button(app).click();
        await settle();
        expect(moves).toEqual([
            [1, "change_all"],
            [2, "change_later"],
        ]);
        expect(app.closed()).toBe(true);
        app.dispose();
    });

    it("clears the topic with its button, which shows only for a topic", async () => {
        const app = await render_form({});
        const clear = (): HTMLButtonElement | null =>
            app.dialog().querySelector<HTMLButtonElement>(".message-move-clear-topic");
        expect(topic_input(app).value).toBe("lunch");
        clear()!.click();
        flush();
        expect(topic_input(app).value).toBe("");
        expect(document.activeElement).toBe(topic_input(app));
        expect(clear()).toBeNull();
        type_topic(app, "dinner");
        expect(clear()).not.toBeNull();
        app.dispose();
    });

    it("closes from the close button in its header", async () => {
        const app = await render_form({});
        const close = app.dialog().querySelector<HTMLButtonElement>(".dialog-close")!;
        expect(close.getAttribute("aria-label")).toBe("Close");
        close.click();
        expect(app.closed()).toBe(true);
        app.dispose();
    });

    it("shows other failures", async () => {
        const app = await render_form({
            actions: {
                async move_messages() {
                    await Promise.resolve();
                    throw new ApiError({msg: "Nope", code: "BAD_REQUEST", http_status: 400});
                },
            },
        });
        type_topic(app, "dinner");
        confirm_button(app).click();
        await settle();
        expect(text_of(app, ".dialog-error")).toBe("Nope");
        expect(app.closed()).toBe(false);
        type_topic(app, "supper");
        expect(app.dialog().querySelector(".dialog-error")).toBeNull();
        confirm_button(app).click();
        await settle();
        expect(text_of(app, ".dialog-error")).toBe("Nope");
        app.dialog().querySelector<HTMLButtonElement>(".message-move-clear-topic")!.click();
        flush();
        expect(app.dialog().querySelector(".dialog-error")).toBeNull();
        confirm_button(app).click();
        await settle();
        expect(text_of(app, ".dialog-error")).toBe("Nope");
        pick_channel(app, "Rome");
        expect(app.dialog().querySelector(".dialog-error")).toBeNull();
        app.dispose();
    });
});

describe("participants not subscribed to the new channel", () => {
    // Hamlet (8) sent message 1, Iago (11) 2, a bot (13) and a former
    // user (14) 3 and 4, all to Denmark > lunch. Only Iago is
    // subscribed to Rome.
    function state_with_participants(): AppState {
        const state = make_state();
        state.users[13] = make_user({user_id: 13, full_name: "Bot", is_bot: true});
        state.users[14] = make_user({user_id: 14, full_name: "Gone", is_active: false});
        state.messages = Object.fromEntries(
            [8, 11, 13, 14].map((sender_id, index) => [
                index + 1,
                make_channel_message({id: index + 1, sender_id, timestamp: Date.now() / 1000}),
            ]),
        );
        state.channel_subscribers = {20: {status: "loaded", subscribed: {11: true}}};
        state.realm.realm_can_add_subscribers_group = {direct_members: [11], direct_subgroups: []};
        return state;
    }

    const warning = (app: Rendered): HTMLElement | null =>
        app.dialog().querySelector<HTMLElement>(".message-move-unsubscribed");

    it("names them, and subscribes them", async () => {
        const app = await render_form({state: state_with_participants(), message_id: undefined});
        expect(warning(app)).toBeNull();
        pick_channel(app, "Rome");
        expect(app.actions.calls).toContainEqual(["load_channel_subscribers", 20]);
        expect(warning(app)!.querySelector("span")!.textContent).toBe(
            "Some topic participants (King Hamlet) are not subscribed to #Rome.",
        );
        warning(app)!.querySelector("button")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["subscribe_users_to_channel", 20, [8]]);
        // The button goes away, and its focus with it.
        expect(document.activeElement).toBe(topic_input(app));
        app.update((draft) => {
            draft.channel_subscribers[20]!.subscribed[8] = true;
        });
        expect(warning(app)).toBeNull();
        app.dispose();
    });

    it("leaves the focus where the user went while it subscribes them", async () => {
        const app = await render_form({state: state_with_participants(), message_id: undefined});
        pick_channel(app, "Rome");
        warning(app)!.querySelector("button")!.click();
        const filter = app.dialog().querySelector<HTMLInputElement>("[role=combobox]")!;
        filter.focus();
        await settle();
        expect(app.actions.calls).toContainEqual(["subscribe_users_to_channel", 20, [8]]);
        expect(document.activeElement).toBe(filter);
        app.dispose();
    });

    it("counts only the senders of the messages that move", async () => {
        const app = await render_form({state: state_with_participants(), message_id: 1});
        pick_channel(app, "Rome");
        choose_mode(app, "change_one");
        expect(warning(app)!.querySelector("span")!.textContent).toBe(
            "Message sender (King Hamlet) is not subscribed to #Rome.",
        );
        app.dispose();

        const later = await render_form({state: state_with_participants(), message_id: 2});
        pick_channel(later, "Rome");
        choose_mode(later, "change_later");
        expect(warning(later)).toBeNull();
        later.dispose();
    });

    it("counts many instead of naming them, and tells of a failure", async () => {
        const state = state_with_participants();
        for (const id of [21, 22, 23, 24, 25]) {
            state.users[id] = make_user({user_id: id, full_name: `User ${id}`});
            state.messages[id] = make_channel_message({id, sender_id: id});
        }
        const app = await render_form({
            state,
            message_id: undefined,
            actions: {
                async subscribe_users_to_channel() {
                    await Promise.resolve();
                    throw new Error("offline");
                },
            },
        });
        pick_channel(app, "Rome");
        expect(warning(app)!.textContent).toBe(
            "6 topic participants are not subscribed to #Rome.Subscribe all of them",
        );
        warning(app)!.querySelector("button")!.click();
        await settle();
        expect(app.dialog().textContent).toContain("Failed to subscribe participants");
        app.dispose();
    });
});
