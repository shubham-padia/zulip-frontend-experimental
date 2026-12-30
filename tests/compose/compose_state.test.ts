// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import type {ComposeController} from "../../src/compose/compose_state.ts";
import {compose_controller, draft_compose_options} from "../../src/compose/compose_state.ts";
import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {MessagesMoved} from "../../src/state/message_moves.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {system_group_ids} from "../fixtures/example_group.ts";

afterEach(() => {
    localStorage.clear();
});

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const denmark: Narrow = {kind: "channel", channel_id: 9};
const hamlet: Narrow = {kind: "dm", user_ids: [8]};

function setup(state: AppState = make_app_state()): {
    compose: ComposeController;
    drafts: ReturnType<typeof compose_drafts>;
    snapshot: () => ReturnType<ComposeController["snapshot"]>;
} {
    const compose = compose_controller(state);
    return {
        compose,
        drafts: compose_drafts(state),
        snapshot() {
            flush();
            return compose.snapshot();
        },
    };
}

describe("start", () => {
    it("opens to the narrow's conversation", () => {
        const {compose, snapshot} = setup();
        expect(snapshot().open).toBe(false);
        expect(compose.start({message_type: "channel", trigger: "reply_button"}, lunch)).toBe(
            "content",
        );
        expect(snapshot()).toEqual({
            open: true,
            recipient: {kind: "channel", channel_id: 9, topic: "lunch"},
            content: "",
            is_unedited_restored_draft: false,
        });
        expect(compose.start({message_type: "dm", trigger: "reply_button"}, hamlet)).toBe(
            "content",
        );
        expect(snapshot().recipient).toEqual({kind: "dm", user_ids: [8]});
    });

    it("asks a spectator to log in instead", () => {
        const {compose, snapshot} = setup(make_app_state({is_spectator: true}));
        expect(
            compose.start({message_type: "channel", trigger: "reply_button"}, lunch),
        ).toBeUndefined();
        expect(snapshot().open).toBe(false);
        expect(login_prompt()).toEqual({});
        close_login_prompt();
    });

    it("leaves the box closed for a reply in an archived channel", () => {
        const state = make_app_state();
        state.archived_channels[30] = make_channel({stream_id: 30, is_archived: true});
        const {compose, snapshot} = setup(state);
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(
            compose.start(
                {message_type: "channel", trigger: "message_reply", channel_id: 30, topic: "x"},
                lunch,
            ),
        ).toBeUndefined();
        expect(snapshot().open).toBe(false);
        // Without a topic, as in Zulip, the box opens to pick
        // another channel.
        expect(
            compose.start(
                {message_type: "channel", trigger: "new_conversation", channel_id: 30},
                undefined,
            ),
        ).toBe("channel");
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: undefined, topic: ""});
    });

    it("focuses the first field to fill in", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {compose} = setup(state);
        expect(compose.start({message_type: "channel", trigger: "reply_button"}, denmark)).toBe(
            "topic",
        );
        expect(
            compose.start(
                {message_type: "channel", trigger: "reply_button"},
                {kind: "combined_feed"},
            ),
        ).toBe("channel");
        expect(compose.start({message_type: "dm", trigger: "new_direct_message"}, hamlet)).toBe(
            "dm",
        );
    });

    it("starts a new topic in the narrow's channel", () => {
        const {compose, snapshot} = setup();
        expect(compose.start({message_type: "channel", trigger: "new_conversation"}, lunch)).toBe(
            "topic",
        );
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: 9, topic: ""});
        expect(compose.start({message_type: "channel", trigger: "compose_hotkey"}, lunch)).toBe(
            "topic",
        );
    });

    it("starts at the message in a channel with only the empty topic", () => {
        const state = make_app_state();
        state.channels[9]!.topics_policy = "empty_topic_only";
        const {compose} = setup(state);
        for (const trigger of ["new_conversation", "compose_hotkey"] as const) {
            expect(compose.start({message_type: "channel", trigger}, lunch)).toBe("content");
        }
    });

    it("starts a new topic from a channel's button in the left sidebar", () => {
        const state = make_app_state();
        const {compose, snapshot} = setup(state);
        const options = {
            message_type: "channel",
            trigger: "new_topic_button",
            channel_id: 9,
            topic: "",
            keep_composebox_empty: true,
        } as const;
        expect(compose.start(options, hamlet)).toBe("topic");
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: 9, topic: ""});
        state.channels[9]!.topics_policy = "empty_topic_only";
        expect(compose.start(options, lunch)).toBe("content");
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: 9, topic: ""});
    });

    it("picks the only subscribed channel for a new topic", () => {
        const state = make_app_state({channels: {10: make_channel({stream_id: 10})}});
        const {compose, snapshot} = setup(state);
        compose.start({message_type: "channel", trigger: "new_conversation"}, hamlet);
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: 10, topic: ""});
    });

    it("leaves out a channel the user is not subscribed to", () => {
        const {compose, snapshot} = setup();
        compose.start(
            {message_type: "channel", trigger: "reply_button", channel_id: 404, topic: "x"},
            undefined,
        );
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: undefined, topic: ""});
    });

    it("takes content, saving what the box had as a draft", () => {
        const {compose, drafts, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        compose.start({message_type: "channel", trigger: "reply_button", content: "Quote"}, lunch);
        expect(snapshot().content).toBe("Quote");
        expect(Object.values(drafts.get_all()).map((draft) => draft.content)).toEqual(["Pizza?"]);
    });

    it("keeps the content when opened again to the same conversation", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(snapshot().content).toBe("Pizza?");
    });
});

describe("drafts", () => {
    it("edits the draft it was opened with", () => {
        const {compose, drafts, snapshot} = setup();
        const draft_id = drafts.add({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
            content: "Pizza?",
            updated_at: 1,
            is_sending_saving: false,
        });
        compose.start(
            {
                message_type: "channel",
                trigger: "restore_draft",
                channel_id: 9,
                topic: "lunch",
                content: "Pizza?",
                draft_id,
            },
            lunch,
        );
        expect(snapshot().content).toBe("Pizza?");
        compose.set_content("Pizza!");
        expect(Object.keys(drafts.get_all())).toEqual([draft_id]);
        expect(drafts.get(draft_id)?.content).toBe("Pizza!");
    });

    it("saves the content when the box closes, and restores it", () => {
        const {compose, drafts, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        compose.cancel();
        expect(snapshot()).toMatchObject({open: false, content: ""});
        expect(Object.values(drafts.get_all())).toMatchObject([
            {kind: "channel", channel_id: 9, topic: "lunch", content: "Pizza?"},
        ]);
        compose.start(
            {message_type: "channel", trigger: "reply_button"},
            {...lunch, topic: "LUNCH"},
        );
        expect(snapshot().content).toBe("Pizza? ");
        // An unedited restored draft is not new content, so another
        // narrow closes the box.
        compose.on_narrow(denmark);
        expect(snapshot().open).toBe(false);
        expect(Object.values(drafts.get_all())).toHaveLength(1);
    });

    it("doesn't restore a draft when asked to keep the box empty", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.set_content("Hello!");
        compose.cancel();
        compose.start(
            {message_type: "dm", trigger: "reply_button", keep_composebox_empty: true},
            hamlet,
        );
        expect(snapshot().content).toBe("");
        compose.cancel();
        compose.start({message_type: "dm", trigger: "reply_button", user_ids: [8]}, undefined);
        expect(snapshot().content).toBe("Hello! ");
    });

    it("restores the newest matching draft", () => {
        const {compose, drafts, snapshot} = setup();
        drafts.add({
            kind: "dm",
            user_ids: [12, 8],
            content: "Older",
            updated_at: 1,
            is_sending_saving: false,
        });
        drafts.add({
            kind: "dm",
            user_ids: [8, 12],
            content: "Newer",
            updated_at: 2,
            is_sending_saving: false,
        });
        drafts.add({
            kind: "dm",
            user_ids: [8],
            content: "Other",
            updated_at: 3,
            is_sending_saving: false,
        });
        drafts.add({
            kind: "dm",
            user_ids: [8, 12],
            content: "Sending",
            updated_at: 4,
            is_sending_saving: true,
        });
        compose.start(
            {message_type: "dm", trigger: "reply_button"},
            {kind: "dm", user_ids: [8, 12]},
        );
        expect(snapshot().content).toBe("Newer ");
        compose.cancel();
        compose.start({message_type: "dm", trigger: "new_direct_message"}, undefined);
        expect(snapshot().content).toBe("");
        compose.start({message_type: "channel", trigger: "new_conversation"}, undefined);
        expect(snapshot().content).toBe("");
    });

    it("saves only messages longer than two characters, unless already saved", () => {
        const {compose, drafts} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Hi");
        expect(drafts.get_all()).toEqual({});
        compose.set_content("Hi!");
        compose.set_content("H");
        expect(Object.values(drafts.get_all())).toMatchObject([{content: "H"}]);
        compose.set_content("");
        expect(drafts.get_all()).toEqual({});
    });

    it("moves the draft with the recipient the user picks", () => {
        const {compose, drafts} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        compose.set_recipient({kind: "channel", channel_id: 10, topic: "food"});
        expect(Object.values(drafts.get_all())).toMatchObject([
            {kind: "channel", channel_id: 10, topic: "food", content: "Pizza?"},
        ]);
    });

    it("saves a new draft when the restored one was deleted", () => {
        const {compose, drafts} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        drafts.delete(Object.keys(drafts.get_all()));
        compose.set_content("Pizza!");
        expect(Object.values(drafts.get_all())).toMatchObject([{content: "Pizza!"}]);
    });
});

describe("on_saved_as_draft", () => {
    it("tells when closing or leaving the box saves new changes", () => {
        const {compose, drafts} = setup();
        let notices = 0;
        const remove = compose.on_saved_as_draft(() => {
            notices += 1;
        });
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.cancel();
        expect(notices).toBe(0);

        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Soup?");
        compose.cancel();
        expect(notices).toBe(1);

        // The restored draft, unchanged, is not news.
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.cancel();
        expect(notices).toBe(1);

        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Soup? Bread?");
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        expect(notices).toBe(2);
        compose.set_content("To Hamlet");
        compose.set_recipient({kind: "dm", user_ids: [12]});
        compose.cancel();
        expect(notices).toBe(3);

        // Emptying the box deletes the draft, without notice.
        compose.start({message_type: "dm", trigger: "reply_button"}, {kind: "dm", user_ids: [12]});
        compose.set_content("");
        compose.cancel();
        expect(notices).toBe(3);

        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Sent");
        compose.start_sending();
        compose.cancel();
        expect(notices).toBe(3);

        remove();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.set_content("Hello there");
        compose.cancel();
        expect(notices).toBe(3);
        expect(Object.keys(drafts.get_all()).length).toBeGreaterThan(0);
    });
});

describe("sending", () => {
    it("keeps the message as a draft until it is sent", () => {
        const {compose, drafts, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Hi");
        const draft_id = compose.start_sending()!;
        expect(snapshot().content).toBe("");
        expect(drafts.get(draft_id)).toMatchObject({content: "Hi", is_sending_saving: true});
    });

    it("restores a draft that could not be scheduled", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Hi");
        const draft_id = compose.start_sending()!;
        compose.scheduling_failed(draft_id);
        compose.scheduling_failed("deleted");
        compose.cancel();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(snapshot().content).toBe("Hi ");
    });

    it("leaves a draft that failed to send to its conversation until it is opened", () => {
        const {compose, drafts, snapshot} = setup();
        const draft_id = drafts.add({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
            content: "Hi",
            updated_at: 1000,
            is_sending_saving: false,
            failed_to_send: true,
        });
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(snapshot().content).toBe("");
        expect(drafts.get(draft_id)?.failed_to_send).toBe(true);

        compose.start(draft_compose_options(draft_id, drafts.get(draft_id)!), lunch);
        expect(snapshot().content).toBe("Hi");
        expect(drafts.get(draft_id)?.failed_to_send).toBe(false);
    });

    it("has nothing to send in a closed box", () => {
        const {compose} = setup();
        expect(compose.start_sending()).toBeUndefined();
    });
});

describe("on_narrow", () => {
    it("leaves a closed box closed, except for direct messages", () => {
        const {compose, snapshot} = setup();
        expect(compose.on_narrow(lunch)).toBeUndefined();
        expect(compose.on_narrow(denmark)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        expect(compose.on_narrow(hamlet)).toBe("content");
        expect(snapshot()).toMatchObject({open: true, recipient: {kind: "dm", user_ids: [8]}});
    });

    it("closes for reading at a message, keeping what the user wrote", () => {
        const {compose, snapshot} = setup();
        expect(compose.on_narrow(hamlet, true)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(compose.on_narrow({...lunch, topic: "dinner"}, true)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Half-written");
        expect(compose.on_narrow(hamlet, true)).toBeUndefined();
        expect(snapshot()).toMatchObject({open: true, content: "Half-written"});
    });

    it("stays open to write more when going to a message just sent", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "dm", trigger: "compose_hotkey"}, denmark);
        compose.set_jumped_to(hamlet);
        expect(compose.on_narrow(hamlet, true)).toBe("content");
        expect(snapshot()).toMatchObject({open: true, recipient: {kind: "dm", user_ids: [8]}});
        // Only once.
        expect(compose.on_narrow(hamlet, true)).toBeUndefined();
    });

    it("closes in a direct message conversation where the user may not write", () => {
        const state = make_app_state();
        state.realm.realm_direct_message_permission_group = system_group_ids.nobody;
        const {compose, snapshot} = setup(state);
        expect(compose.on_narrow(hamlet)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(compose.on_narrow(hamlet)).toBeUndefined();
        expect(snapshot().open).toBe(false);
    });

    it("closes for the next narrow when asked to, saving a draft", () => {
        const {compose, drafts, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Half-written");
        compose.close_on_next_narrow();
        expect(compose.on_narrow(hamlet)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        expect(Object.values(drafts.get_all()).map((draft) => draft.content)).toEqual([
            "Half-written",
        ]);
        // Only once.
        expect(compose.on_narrow(hamlet)).toBe("content");
    });

    it("stays as it is for the next narrow when asked to", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "compose_hotkey"}, lunch);
        compose.keep_open_on_next_narrow();
        // A channel narrow would close an empty box.
        expect(compose.on_narrow(denmark)).toBe("content");
        expect(snapshot()).toMatchObject({
            open: true,
            recipient: {kind: "channel", channel_id: 9, topic: ""},
        });
        // Only once.
        expect(compose.on_narrow(denmark)).toBeUndefined();
        expect(snapshot().open).toBe(false);
        // Nothing opens a closed box.
        compose.keep_open_on_next_narrow();
        expect(compose.on_narrow(hamlet)).toBeUndefined();
        expect(snapshot().open).toBe(false);
    });

    it("closes for a DM narrow with unknown users", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.on_narrow({kind: "dm", user_ids: [99]});
        expect(snapshot().open).toBe(false);
    });

    it("keeps new content and edited recipients", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Pizza?");
        compose.on_narrow({kind: "topic", channel_id: 10, topic: "other"});
        compose.on_narrow({kind: "combined_feed"});
        compose.on_narrow({kind: "topic", channel_id: 9, topic: "other"});
        expect(snapshot()).toMatchObject({
            open: true,
            recipient: {kind: "channel", channel_id: 9, topic: "lunch"},
            content: "Pizza?",
        });

        compose.set_content("");
        compose.set_recipient({kind: "channel", channel_id: 9, topic: "mine"});
        compose.on_narrow({kind: "topic", channel_id: 9, topic: "other"});
        compose.on_narrow({kind: "topic", channel_id: 10, topic: "other"});
        compose.on_narrow(undefined);
        expect(snapshot()).toMatchObject({open: true, recipient: {topic: "mine"}});
    });

    it("follows a topic narrow in the same channel when empty", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.on_narrow({kind: "topic", channel_id: 9, topic: "dinner"});
        expect(snapshot().recipient).toEqual({kind: "channel", channel_id: 9, topic: "dinner"});
        compose.on_narrow({kind: "topic", channel_id: 10, topic: "dinner"});
        expect(snapshot().open).toBe(false);
    });

    it("follows the topic when the box has content but no topic", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {compose, snapshot} = setup(state);
        compose.start({message_type: "channel", trigger: "reply_button"}, denmark);
        compose.set_content("Hi");
        compose.on_narrow(lunch);
        expect(snapshot()).toMatchObject({recipient: {topic: "lunch"}, content: "Hi"});
    });

    it("closes for other narrows", () => {
        const {compose, snapshot} = setup();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.on_narrow(lunch);
        expect(snapshot().open).toBe(false);
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.on_narrow(denmark);
        expect(snapshot().open).toBe(false);
        compose.cancel();
        expect(snapshot().open).toBe(false);
    });
});

describe("requests", () => {
    const start_request = {
        kind: "start",
        options: {message_type: "dm", trigger: "new_direct_message"},
    } as const;

    it("go to the compose box on screen, or wait for the next one", async () => {
        const compose = compose_controller(make_app_state());
        const handled: unknown[] = [];
        // Without a box, a plain request is dropped.
        compose.request(start_request);
        compose.request_when_shown(start_request);
        const stop = compose.handle_requests((request) => {
            handled.push(request);
        });
        expect(handled).toEqual([]);
        await Promise.resolve();
        expect(handled).toEqual([start_request]);

        compose.request_when_shown(start_request);
        expect(handled).toHaveLength(2);
        stop();
        compose.request(start_request);
        expect(handled).toHaveLength(2);
    });

    it("do not reach a box that went away before the request ran", async () => {
        const compose = compose_controller(make_app_state());
        const handled: unknown[] = [];
        compose.request_when_shown(start_request);
        const stop = compose.handle_requests((request) => {
            handled.push(request);
        });
        stop();
        await Promise.resolve();
        expect(handled).toEqual([]);
    });
});

describe("start_new_message", () => {
    it("keeps the message as a draft, and restores none until the narrow changes", () => {
        const {compose, drafts, snapshot} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("Later");
        compose.start_new_message();
        expect(snapshot()).toMatchObject({
            open: true,
            recipient: {kind: "channel", channel_id: 9, topic: "lunch"},
            content: "",
        });
        expect(Object.values(drafts.get_all())).toMatchObject([{content: "Later"}]);

        compose.set_content("Now");
        const sending = compose.start_sending()!;
        drafts.delete([sending]);
        compose.cancel();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(snapshot().content).toBe("");

        compose.cancel();
        compose.on_narrow(denmark);
        compose.on_narrow(lunch);
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        expect(snapshot().content).toBe("Later ");
    });
});

describe("follow_move", () => {
    const someone = 8;
    function move(fields: Partial<MessagesMoved> = {}): MessagesMoved {
        return {
            message_ids: [1, 2],
            from: {stream_id: 9, topic: "lunch"},
            to: {stream_id: 9, topic: "dinner"},
            propagate_mode: "change_all",
            user_id: someone,
            ...fields,
        };
    }

    function moved_from(compose: ComposeController): ReturnType<ComposeController["moved_from"]> {
        flush();
        return compose.moved_from();
    }

    function compose_to_lunch(): ReturnType<typeof setup> {
        const session = setup();
        session.compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        session.compose.set_content("Hungry");
        return session;
    }

    it("moves the box and the topic's drafts with it", () => {
        const {compose, drafts, snapshot} = compose_to_lunch();
        const other_draft = {
            kind: "channel",
            channel_id: 9,
            topic: "breakfast",
            content: "Eggs",
            updated_at: 1,
            is_sending_saving: false,
        } as const;
        drafts.add({...other_draft, topic: "Lunch"});
        drafts.add(other_draft);
        compose.follow_move(move({to: {stream_id: 10, topic: "dinner"}}));
        expect(snapshot()).toMatchObject({
            recipient: {kind: "channel", channel_id: 10, topic: "dinner"},
            content: "Hungry",
        });
        expect(moved_from(compose)).toEqual({channel_id: 9, topic: "lunch"});
        expect(Object.values(drafts.get_all())).toMatchObject([
            {channel_id: 10, topic: "dinner", content: "Hungry"},
            {channel_id: 10, topic: "dinner", content: "Eggs"},
            {channel_id: 9, topic: "breakfast"},
        ]);
        // Another recipient makes the notice moot.
        compose.set_recipient({kind: "channel", channel_id: 9, topic: "tea"});
        expect(moved_from(compose)).toBeUndefined();
    });

    it("moves without a notice for the user's own move, or a resolved topic", () => {
        const {compose, snapshot} = compose_to_lunch();
        compose.follow_move(move({to: {stream_id: 9, topic: "✔ lunch"}}));
        expect(snapshot().recipient).toMatchObject({topic: "✔ lunch"});
        expect(moved_from(compose)).toBeUndefined();
        compose.follow_move(move({from: {stream_id: 9, topic: "✔ lunch"}, user_id: 11}));
        expect(snapshot().recipient).toMatchObject({topic: "dinner"});
        expect(moved_from(compose)).toBeUndefined();
    });

    it("stays for the move of one message, or of another topic", () => {
        const {compose, snapshot} = compose_to_lunch();
        compose.follow_move(move({propagate_mode: "change_one"}));
        compose.follow_move(move({from: {stream_id: 9, topic: "tea"}}));
        expect(snapshot().recipient).toMatchObject({topic: "lunch"});
    });
});

describe("the next session", () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it("opens the box with the message, however short", () => {
        const {compose} = setup();
        compose.start({message_type: "channel", trigger: "reply_button"}, lunch);
        compose.set_content("hi");
        compose.save_for_next_session();

        const next = setup();
        next.compose.restore_from_last_session();
        expect(next.snapshot()).toEqual({
            open: true,
            recipient: {kind: "channel", channel_id: 9, topic: "lunch"},
            content: "hi",
            is_unedited_restored_draft: false,
        });
        // Showing the view leaves the box as it is.
        next.compose.on_narrow(denmark);
        expect(next.snapshot().content).toBe("hi");
        // The box goes on with the same draft.
        next.compose.set_content("hi there");
        expect(Object.values(next.drafts.get_all()).map(({content}) => content)).toEqual([
            "hi there",
        ]);

        const later = setup();
        later.compose.restore_from_last_session();
        expect(later.snapshot().open).toBe(false);
    });

    it("leaves a message that was being sent to its conversation", () => {
        const {compose} = setup();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.set_content("On its way");
        compose.start_sending();
        compose.save_for_next_session();
        const next = setup();
        next.compose.restore_from_last_session();
        expect(next.snapshot().open).toBe(false);
    });

    it("leaves the box closed for another user, or with nothing to restore", () => {
        const {compose} = setup();
        compose.save_for_next_session();
        compose.start({message_type: "dm", trigger: "reply_button"}, hamlet);
        compose.set_content("Private");
        compose.save_for_next_session();
        const other = setup(make_app_state({current_user_id: 8}));
        other.compose.restore_from_last_session();
        expect(other.snapshot().open).toBe(false);
    });
});
