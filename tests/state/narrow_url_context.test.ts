import {createStore, flush} from "solid-js";
import {expect, it} from "vitest";

import {server_event_schema} from "../../src/api/server_events.ts";
import {narrow_to_hash, parse_narrow_hash} from "../../src/narrow_url.ts";
import {apply_events} from "../../src/state/events.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";

it("builds and parses narrow URLs from the app state", () => {
    const context = make_narrow_url_context(make_app_state());
    expect(narrow_to_hash({kind: "topic", channel_id: 9, topic: "lunch"}, context)).toBe(
        "#narrow/channel/9-Denmark/topic/lunch",
    );
    expect(narrow_to_hash({kind: "dm", user_ids: [8]}, context)).toBe("#narrow/dm/8-King-Hamlet");
    expect(parse_narrow_hash("#narrow/dm/me", context)).toEqual({kind: "dm", user_ids: [11]});
    expect(context.user_full_name(99)).toBeUndefined();
    expect(context.channel_name(99)).toBeUndefined();
});

it("finds channels by name without regard to case", () => {
    const context = make_narrow_url_context(make_app_state());
    expect(context.channel_id_by_name("denmark")).toBe(9);
    expect(context.channel_id_by_name("VERONA")).toBe(10);
    expect(context.channel_id_by_name("Elsinore")).toBeUndefined();
    expect(parse_narrow_hash("#narrow/stream/verona", context)).toEqual({
        kind: "channel",
        channel_id: 10,
    });
});

it("knows channels the user is not subscribed to", () => {
    const context = make_narrow_url_context(
        make_app_state({
            unsubscribed_channels: {20: make_channel_info({stream_id: 20, name: "Rome"})},
        }),
    );
    expect(narrow_to_hash({kind: "channel", channel_id: 20}, context)).toBe(
        "#narrow/channel/20-Rome",
    );
    expect(parse_narrow_hash("#narrow/stream/rome", context)).toEqual({
        kind: "channel",
        channel_id: 20,
    });
});

it("finds a renamed channel by its old name, unless another has it now", () => {
    const [state, set_state] = createStore(make_app_state());
    const context = make_narrow_url_context(state);
    const events = [
        server_event_schema.parse({
            id: 0,
            type: "stream",
            op: "update",
            stream_id: 9,
            property: "name",
            value: "Danmark",
        }),
    ];
    set_state((draft) => {
        apply_events(draft, events);
    });
    flush();
    expect(parse_narrow_hash("#narrow/stream/Denmark", context)).toEqual({
        kind: "channel",
        channel_id: 9,
    });
    expect(context.channel_id_by_name("Denmark")).toBeUndefined();
    set_state((draft) => {
        draft.unsubscribed_channels[20] = make_channel_info({stream_id: 20, name: "Denmark"});
    });
    flush();
    expect(parse_narrow_hash("#narrow/stream/Denmark", context)).toEqual({
        kind: "channel",
        channel_id: 20,
    });
});

it("finds no old channel for the names of what every object has", () => {
    const context = make_narrow_url_context(make_app_state());
    expect(context.channel_id_by_old_name("constructor")).toBeUndefined();
    expect(context.channel_id_by_old_name("__proto__")).toBeUndefined();
});

it("reads the state when called, so it sees later changes", () => {
    const state = make_app_state();
    const context = make_narrow_url_context(state);
    state.channels[9]!.name = "Elsinore";
    state.current_user_id = 8;
    expect(context.channel_name(9)).toBe("Elsinore");
    expect(context.current_user_id).toBe(8);
});

it("finds users by email, or by a full name only one user has", () => {
    const [state, set_state] = createStore(make_app_state());
    const context = make_narrow_url_context(state);
    expect(context.user_id_by_email_or_name("HAMLET@zulip.com")).toBe(8);
    expect(context.user_id_by_email_or_name("king hamlet")).toBe(8);
    expect(context.user_id_by_email_or_name("nobody")).toBeUndefined();
    set_state((draft) => {
        draft.users[8]!.delivery_email = "hamlet@example.com";
    });
    flush();
    expect(context.user_id_by_email_or_name("hamlet@example.com")).toBe(8);
    set_state((draft) => {
        draft.users[13] = make_user({
            user_id: 13,
            full_name: "King Hamlet",
            email: "other@zulip.com",
        });
    });
    flush();
    expect(context.user_id_by_email_or_name("King Hamlet")).toBeUndefined();
});

it("names archived channels in their URLs", () => {
    const context = make_narrow_url_context(
        make_app_state({
            archived_channels: {
                21: make_channel_info({stream_id: 21, name: "Troy", is_archived: true}),
            },
        }),
    );
    expect(narrow_to_hash({kind: "channel", channel_id: 21}, context)).toBe(
        "#narrow/channel/21-Troy",
    );
    expect(context.channel_id_by_name("troy")).toBe(21);
});
