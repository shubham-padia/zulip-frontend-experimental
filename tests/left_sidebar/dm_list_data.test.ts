import {expect, it} from "vitest";

import {get_dm_list} from "../../src/left_sidebar/dm_list_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";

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
        recent_dm_conversations: {"8": 10, "8,12": 30, "": 20},
        unread_direct_message_counts: {"8,12": 2, "11": 1},
    });
    const list = get_dm_list(state, no_options);
    expect(list.items).toEqual([
        {
            key: "8,12",
            user_ids: [8, 12],
            name: "King Hamlet, Othello, the Moor of Venice",
            unread_count: 2,
            is_active: false,
            is_group: true,
            is_bot: false,
            presence: undefined,
        },
        {
            key: "",
            user_ids: [11],
            name: "Iago",
            unread_count: 1,
            is_active: false,
            is_group: false,
            is_bot: false,
            presence: "active",
        },
        {
            key: "8",
            user_ids: [8],
            name: "King Hamlet",
            unread_count: 0,
            is_active: false,
            is_group: false,
            is_bot: false,
            presence: "offline",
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

it("filters conversations by their participants' names", () => {
    const state = make_state({recent_dm_conversations: {"8": 3, "12": 2, "8,12": 1, "": 0}});
    const keys = (search_term: string): string[] =>
        get_dm_list(state, {...no_options, search_term}).items.map((item) => item.key);
    expect(keys("ham")).toEqual(["8", "8,12"]);
    expect(keys("iago")).toEqual([""]);
    expect(keys("nobody")).toEqual([]);
});

it("names users the client does not know", () => {
    const state = make_state({recent_dm_conversations: {"99": 1}});
    expect(get_dm_list(state, no_options).items[0]).toMatchObject({
        name: "Unknown user",
        presence: undefined,
    });
});

it("hides conversations with only muted users, unless current, and names muted users", () => {
    const state = make_state({
        recent_dm_conversations: {"8": 30, "8,12": 20, "20": 10},
        muted_user_ids: {8: true},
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
