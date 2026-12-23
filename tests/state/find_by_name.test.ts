import {createStore, flush, untrack} from "solid-js";
import {expect, it} from "vitest";

import {find_users_by_name, get_sub, get_sub_by_name} from "../../src/state/find_by_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";

it("finds users by name, in any case", () => {
    const [state, set_state] = createStore(
        make_app_state({
            users: {
                8: make_user({user_id: 8, full_name: "King Hamlet"}),
                12: make_user({user_id: 12, full_name: "Othello"}),
            },
        }),
    );
    const ids_named = (name: string): number[] =>
        untrack(() => find_users_by_name(state, name).map((user) => user.user_id));
    expect(ids_named("king hamlet")).toEqual([8]);
    expect(ids_named("Hamlet")).toEqual([]);

    set_state((draft) => {
        draft.users[12]!.full_name = "King hamlet";
    });
    flush();
    expect(ids_named("King Hamlet")).toEqual([8, 12]);
    expect(ids_named("Othello")).toEqual([]);
});

it("finds a channel by name, in any case", () => {
    const [state, set_state] = createStore(
        make_app_state({
            channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
            unsubscribed_channels: {10: make_channel_info({stream_id: 10, name: "Verona"})},
            archived_channels: {
                11: make_channel_info({stream_id: 11, name: "Rome", is_archived: true}),
            },
        }),
    );
    const id_named = (name: string): number | undefined =>
        untrack(() => get_sub(name, state)?.stream_id);
    expect(id_named("denmark")).toBe(9);
    expect(id_named("VERONA")).toBe(10);
    expect(id_named("Rome")).toBe(11);
    expect(id_named("Scotland")).toBeUndefined();

    set_state((draft) => {
        draft.channels[9]!.name = "Scotland";
    });
    flush();
    expect(id_named("Scotland")).toBe(9);
    expect(id_named("Denmark")).toBeUndefined();
});

it("finds a channel by a name it had before", () => {
    const state = make_app_state({
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        archived_channels: {12: make_channel_info({stream_id: 12, name: "Old"})},
        channel_ids_by_old_name: {danmark: 9, old: 9},
    });
    expect(get_sub("Danmark", state)).toBeUndefined();
    expect(get_sub_by_name("Danmark", state)?.stream_id).toBe(9);
    expect(get_sub_by_name("old", state)?.stream_id).toBe(12);
    expect(get_sub_by_name("Rome", state)).toBeUndefined();
});
