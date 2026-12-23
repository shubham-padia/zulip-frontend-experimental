// @vitest-environment jsdom

import {createRoot, createStore, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {MessageLocation} from "../../src/api/messages.ts";
import {
    close_beside_inbox,
    link_beside_inbox,
    open_beside_inbox,
    replace_shown_link,
    shown_view_hash,
} from "../../src/routing/beside_inbox.ts";
import {follow_moved_links} from "../../src/routing/moved_links.ts";
import {create_narrow_route, create_shown_route} from "../../src/routing/narrow_route.ts";
import {notify_messages_moved} from "../../src/state/message_moves.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_empty_narrow} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

const lunch = "#narrow/channel/9-Denmark/topic/lunch";
const dinner = "#narrow/channel/9-Denmark/topic/dinner";
const lunch_key = narrow_key({kind: "topic", channel_id: 9, topic: "lunch"});

const now_at_dinner: MessageLocation = {
    type: "stream",
    stream_id: 9,
    topic: "dinner",
    past_places: [{stream_id: 9, topic: "Lunch"}],
};

let dispose: (() => void) | undefined;

beforeEach(() => {
    window.location.hash = "";
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    window.location.hash = "";
});

// Opens a link, and returns the hash it ends at.
function open(
    hash: string,
    location: MessageLocation | undefined,
    fields: Partial<AppState> = {},
): {
    get_message_location: ReturnType<typeof vi.fn<(id: number) => Promise<MessageLocation>>>;
    set_state: (change: (draft: AppState) => void) => void;
} {
    const get_message_location = vi.fn(async (message_id: number) => {
        await Promise.resolve();
        if (location === undefined) {
            throw new Error(`No message ${message_id}`);
        }
        return location;
    });
    window.location.hash = hash;
    const [state, set_state] = createStore(make_app_state(fields));
    dispose = createRoot((dispose_root) => {
        follow_moved_links({
            route: create_narrow_route(state),
            state,
            actions: {get_message_location},
        });
        return dispose_root;
    });
    flush();
    return {
        get_message_location,
        set_state(change) {
            set_state(change);
            flush();
        },
    };
}

async function settled(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

describe("a link with a message of the conversation", () => {
    it("goes to where the message is now", async () => {
        const {get_message_location} = open(`${lunch}/with/30`, now_at_dinner);
        await settled();
        expect(window.location.hash).toBe(`${dinner}/with/30`);
        expect(get_message_location).toHaveBeenCalledWith(30);
    });

    it("goes to a direct message conversation", async () => {
        open(`${lunch}/with/30`, {type: "private", user_ids: [8, 11]}, {current_user_id: 8});
        await settled();
        expect(window.location.hash).toMatch(/^#narrow\/dm\/11-[^/]+\/with\/30$/);
    });

    it("stays when the message is still there, or is gone", async () => {
        open(`${lunch}/with/30`, {...now_at_dinner, topic: "lunch"});
        await settled();
        expect(window.location.hash).toBe(`${lunch}/with/30`);
        dispose?.();
        open(`${lunch}/with/31`, undefined);
        await settled();
        expect(window.location.hash).toBe(`${lunch}/with/31`);
    });

    it("asks nothing about a message known to be there", async () => {
        const messages = {30: make_channel_message({id: 30, topic: "lunch"})};
        const loaded = open(`${lunch}/with/30`, now_at_dinner, {messages});
        await settled();
        expect(loaded.get_message_location).not.toHaveBeenCalled();
        dispose?.();
        // The newest message of the topic in the channel's list.
        const newest = open(`${lunch}/with/3`, now_at_dinner);
        await settled();
        expect(newest.get_message_location).not.toHaveBeenCalled();
        expect(window.location.hash).toBe(`${lunch}/with/3`);
    });

    it("does not lead a view back that the user left meanwhile", async () => {
        open(`${lunch}/with/30`, now_at_dinner);
        window.location.hash = "#inbox";
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        await settled();
        expect(window.location.hash).toBe("#inbox");
    });
});

describe("a link near a message", () => {
    it("goes to the message's topic if it was moved from the link's", async () => {
        open(`${lunch}/near/30`, now_at_dinner);
        await settled();
        expect(window.location.hash).toBe(`${dinner}/near/30`);
    });

    it("stays if the message was never in the link's topic", async () => {
        open(`${lunch}/near/30`, {...now_at_dinner, past_places: []});
        await settled();
        expect(window.location.hash).toBe(`${lunch}/near/30`);
    });

    it("goes to the message where nobody may see its history", async () => {
        const {realm} = make_app_state();
        open(
            `${lunch}/near/30`,
            {...now_at_dinner, past_places: []},
            {realm: {...realm, realm_message_edit_history_visibility_policy: "none"}},
        );
        await settled();
        expect(window.location.hash).toBe(`${dinner}/near/30`);
    });

    it("stays for a direct message, and in views that are not topics", async () => {
        open(`${lunch}/near/30`, {type: "private", user_ids: [8, 11]});
        await settled();
        expect(window.location.hash).toBe(`${lunch}/near/30`);
        dispose?.();
        const channel = open("#narrow/channel/9-Denmark/near/30", now_at_dinner);
        await settled();
        expect(channel.get_message_location).not.toHaveBeenCalled();
    });
});

describe("the link of an open topic", () => {
    const messages = {
        30: make_channel_message({id: 30, topic: "lunch"}),
        31: make_channel_message({id: 31, topic: "lunch"}),
        40: make_direct_message({id: 40}),
    };

    function move(message_ids: number[]): void {
        notify_messages_moved([
            {
                message_ids,
                from: {stream_id: 9, topic: "lunch"},
                to: {stream_id: 9, topic: "dinner"},
                propagate_mode: "change_one",
            },
        ]);
    }

    it("names a message that stays when its own is moved away", () => {
        const narrows = {[lunch_key]: {...make_empty_narrow(), message_ids: [30, 31]}};
        open(`${lunch}/with/31`, undefined, {messages, narrows});
        move([30]);
        expect(window.location.hash).toBe(`${lunch}/with/31`);
        move([31]);
        expect(window.location.hash).toBe(`${lunch}/with/30`);
        move([30, 31]);
        expect(window.location.hash).toBe(lunch);
    });

    it("lasts once the user sends a message there", () => {
        const narrows = {[lunch_key]: {...make_empty_narrow(), message_ids: [30]}};
        const {set_state} = open(lunch, undefined, {messages, narrows});
        window.history.replaceState({kept: true}, "", lunch);
        expect(window.location.hash).toBe(lunch);
        const add = (id: number, sender_id: number): void => {
            set_state((draft) => {
                draft.messages[id] = make_channel_message({id, topic: "lunch", sender_id});
                draft.narrows[lunch_key]?.message_ids.push(id);
            });
        };
        const me = make_app_state().current_user_id;
        add(32, me + 1);
        expect(window.location.hash).toBe(lunch);
        // Still being sent.
        add(32.01, me);
        expect(window.location.hash).toBe(lunch);
        add(33, me);
        expect(window.location.hash).toBe(`${lunch}/with/33`);
        expect(window.history.state).toEqual({kept: true});
    });
});

describe("a conversation beside the Inbox", () => {
    afterEach(() => {
        close_beside_inbox();
    });

    it("goes to where its message is now, and the Inbox stays", async () => {
        window.location.hash = "#inbox";
        const [state] = createStore(make_app_state());
        dispose = createRoot((dispose_root) => {
            follow_moved_links({
                route: create_shown_route(state, create_narrow_route(state)),
                state,
                actions: {get_message_location: vi.fn().mockResolvedValue(now_at_dinner)},
            });
            return dispose_root;
        });
        flush();
        open_beside_inbox(`${lunch}/with/30`);
        flush();
        await settled();
        expect(link_beside_inbox()).toBe(`${dinner}/with/30`);
        expect(shown_view_hash()).toBe(`${dinner}/with/30`);
        expect(window.location.hash).toBe("#inbox");
    });

    it("gets a better link without being shown anew", () => {
        open_beside_inbox(lunch);
        flush();
        replace_shown_link(`${lunch}/with/31`);
        flush();
        expect(shown_view_hash()).toBe(`${lunch}/with/31`);
        expect(link_beside_inbox()).toBe(lunch);
    });
});
