import {expect, it} from "vitest";

import {get_dm_list, last_dm} from "../../src/left_sidebar/dm_list_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

// Iago (11) is the current user. Users 20 to 39 exist too.
function make_state(fields: Partial<AppState> = {}): AppState {
    const state = make_app_state(fields);
    for (let user_id = 20; user_id < 40; user_id += 1) {
        state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
    }
    return state;
}

const no_options = {active_key: undefined, show_all: false, search_term: ""};

it("lists conversations newest first, with their unread counts", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 10, "8,12": 30, "11": 20},
        unread_direct_message_counts: {"8,12": 2, "11": 1},
    });
    const list = get_dm_list(state, no_options);
    expect(list.items).toEqual([
        {
            key: "8,12",
            user_ids: [8, 12],
            name: "King Hamlet, Othello, the Moor of Venice",
            unread_count: 2,
            has_unread_mention: false,
            is_active: false,
            is_current_user: false,
            is_group: true,
            is_bot: false,
            is_guest: false,
            presence: undefined,
            status_emoji: undefined,
        },
        {
            key: "11",
            user_ids: [11],
            name: "Iago",
            unread_count: 1,
            has_unread_mention: false,
            is_active: false,
            is_current_user: true,
            is_group: false,
            is_bot: false,
            is_guest: false,
            presence: "active",
            status_emoji: undefined,
        },
        {
            key: "8",
            user_ids: [8],
            name: "King Hamlet",
            unread_count: 0,
            has_unread_mention: false,
            is_active: false,
            is_current_user: false,
            is_group: false,
            is_bot: false,
            is_guest: false,
            presence: "offline",
            status_emoji: undefined,
        },
    ]);
    expect(list.has_more).toBe(false);
});

it("shows eight conversations, and older unread ones up to fifteen", () => {
    const recent: Record<string, number> = {};
    const unread: Record<string, number> = {};
    for (let user_id = 20; user_id < 40; user_id += 1) {
        recent[String(user_id)] = 100 - user_id;
        if (user_id >= 30) {
            unread[String(user_id)] = 1;
        }
    }
    const state = make_state({
        recent_dm_conversations: recent,
        unread_direct_message_counts: unread,
    });
    const list = get_dm_list(state, no_options);
    expect(list.items.map((item) => item.key)).toEqual([
        ...Array.from({length: 8}, (_, i) => String(20 + i)),
        ...Array.from({length: 7}, (_, i) => String(30 + i)),
    ]);
    expect(list.has_more).toBe(true);
    expect(list.more_unread_count).toBe(3);
    expect(get_dm_list(state, {...no_options, show_all: true}).items).toHaveLength(20);
    // The current conversation is always shown.
    const with_active = get_dm_list(state, {...no_options, active_key: "29"});
    expect(with_active.items.find((item) => item.key === "29")?.is_active).toBe(true);
});

it("puts a current conversation with no messages first", () => {
    const state = make_state({recent_dm_conversations: {"8": 10}});
    const list = get_dm_list(state, {...no_options, active_key: "12"});
    expect(list.items.map((item) => [item.key, item.is_active])).toEqual([
        ["12", true],
        ["8", false],
    ]);
    // Not one with someone who does not exist, as from a mistyped URL.
    const unknown = get_dm_list(state, {...no_options, active_key: "999"});
    expect(unknown.items.map((item) => item.key)).toEqual(["8"]);
});

it("hides read conversations with deactivated users", () => {
    const state = make_state({
        recent_dm_conversations: {"20": 3, "21": 2, "8,21": 1},
        unread_direct_message_counts: {"8,21": 1},
    });
    state.users[21]!.is_active = false;
    const list = get_dm_list(state, no_options);
    expect(list.items.map((item) => item.key)).toEqual(["20", "8,21"]);
    expect(list.has_more).toBe(true);
    const all = get_dm_list(state, {...no_options, show_all: true});
    expect(all.items.find((item) => item.key === "21")?.presence).toBe("deactivated");
});

it("marks bots and shows presence", () => {
    const state = make_state({recent_dm_conversations: {"20": 2, "21": 1}});
    state.users[20]!.is_bot = true;
    state.presences[21] = {
        active_timestamp: undefined,
        idle_timestamp: 1000,
        server_timestamp: 1010,
    };
    const list = get_dm_list(state, no_options);
    expect(list.items.map((item) => [item.is_bot, item.presence])).toEqual([
        [true, "offline"],
        [false, "idle"],
    ]);
});

it("marks a guest once: in the name only where no label can stand", () => {
    const state = make_state({recent_dm_conversations: {"20": 2, "20,21": 1}});
    state.users[20]!.is_guest = true;
    state.realm.realm_enable_guest_user_indicator = true;
    const items = (active_key?: string): [string, boolean][] =>
        get_dm_list(state, {...no_options, active_key}).items.map((item) => [
            item.name,
            item.is_guest,
        ]);
    const {full_name} = state.users[20]!;
    expect(items()[0]).toEqual([full_name, true]);
    expect(items()[1]).toEqual([expect.stringContaining(`${full_name} (guest)`), false]);
    state.muted_users = {20: 1};
    expect(items("20")[0]).toEqual(["Muted user (guest)", false]);
});

it("filters conversations by their participants' names", () => {
    const state = make_state({recent_dm_conversations: {"8": 3, "12": 2, "8,12": 1, "11": 0}});
    const keys = (search_term: string): string[] =>
        get_dm_list(state, {...no_options, search_term}).items.map((item) => item.key);
    expect(keys("ham")).toEqual(["8", "8,12"]);
    expect(keys("iago")).toEqual(["11"]);
    expect(keys("nobody")).toEqual([]);
});

it("keeps the limits while filtering", () => {
    const state = make_state({
        recent_dm_conversations: Object.fromEntries(
            Array.from({length: 10}, (_, i) => [String(20 + i), 100 - i]),
        ),
    });
    state.users[20]!.is_active = false;
    const list = get_dm_list(state, {...no_options, search_term: "user"});
    expect(list.items.map((item) => item.key)).toEqual(
        Array.from({length: 8}, (_, i) => String(21 + i)),
    );
    expect(list.has_more).toBe(true);
});

it("names users the client does not know", () => {
    const state = make_state({recent_dm_conversations: {"99": 1}});
    expect(get_dm_list(state, no_options).items[0]).toMatchObject({
        name: "Unknown user",
        presence: undefined,
        status_emoji: undefined,
    });
});

it("marks conversations with unread mentions", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 3, "11": 2, "12": 1},
        unread_direct_messages: {100: "8", 101: "8", 102: "11", 103: "12"},
        unread_direct_message_counts: {"8": 2, "11": 1, "12": 1},
        // A channel message's mention marks no conversation.
        unread_mention_ids: {101: true, 102: true, 104: true},
    });
    const list = get_dm_list(state, no_options);
    expect(list.items.map((item) => [item.key, item.has_unread_mention])).toEqual([
        ["8", true],
        ["11", true],
        ["12", false],
    ]);
});

it("hides conversations whose participants are all muted, unless current", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 4, "8,12": 3, "12": 2, "20": 1},
        muted_users: {8: 1_764_000_000},
    });
    expect(get_dm_list(state, no_options).items.map((item) => item.key)).toEqual([
        "8,12",
        "12",
        "20",
    ]);
    expect(
        get_dm_list(state, {...no_options, active_key: "8"}).items.map((item) => item.key),
    ).toEqual(["8", "8,12", "12", "20"]);
});

it("shows the status emoji of the other person, as Zulip", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 4, "8,12": 3, "11": 2, "20": 1},
        user_status_emoji: {
            8: {emoji_name: "smile", emoji_code: "1f642", reaction_type: "unicode_emoji"},
            11: {emoji_name: "zulip", emoji_code: "zulip", reaction_type: "zulip_extra_emoji"},
            12: {emoji_name: "car", emoji_code: "1f697", reaction_type: "unicode_emoji"},
            20: {emoji_name: "car", emoji_code: "1f697", reaction_type: "unicode_emoji"},
        },
    });
    state.users[20]!.is_bot = true;
    const emoji = (): [string, string | undefined][] =>
        get_dm_list(state, no_options).items.map((item) => [item.key, item.status_emoji?.name]);
    // Not for groups or bots.
    expect(emoji()).toEqual([
        ["8", "smile"],
        ["8,12", undefined],
        ["11", "zulip"],
        ["20", undefined],
    ]);
});

it("hides conversations with only muted users, unless current, and names muted users", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 30, "8,12": 20, "20": 10},
        muted_users: {8: 1_764_000_000},
    });
    expect(get_dm_list(state, no_options).items.map(({key, name}) => [key, name])).toEqual([
        ["8,12", "Muted user, Othello, the Moor of Venice"],
        ["20", "User 20"],
    ]);
    expect(get_dm_list(state, {...no_options, active_key: "8"}).items.map(({key}) => key)).toEqual([
        "8",
        "8,12",
        "20",
    ]);
});

it("finds a conversation's last message, if the app has it", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 10, "11": 20, "8,12": 30},
        messages: {
            10: make_direct_message({id: 10, recipient_ids: [8, 11]}),
            20: make_direct_message({id: 20, recipient_ids: [11]}),
        },
    });
    expect(last_dm(state, "8")?.id).toBe(10);
    expect(last_dm(state, "11")?.id).toBe(20);
    expect(last_dm(state, "8,12")).toBeUndefined();
    expect(last_dm(state, "12")).toBeUndefined();
    // One being sent is newer.
    state.messages[10.01] = make_direct_message({id: 10.01, recipient_ids: [8, 11]});
    state.local_echo_ids = [10.01];
    expect(last_dm(state, "8")?.id).toBe(10.01);
    expect(last_dm(state, "11")?.id).toBe(20);
});
