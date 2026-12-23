import {expect, it} from "vitest";

import {browse_channels} from "../../src/channels/browse_channels.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";

const state = make_app_state({
    channels: {
        9: make_channel({stream_id: 9, name: "Denmark", description: "Hamlet's home"}),
        10: make_channel({stream_id: 10, name: "verona", invite_only: true}),
    },
    unsubscribed_channels: {
        11: make_channel_info({stream_id: 11, name: "Scotland", description: "Macbeth's"}),
        12: make_channel_info({stream_id: 12, name: "Rome", invite_only: true}),
        13: make_channel_info({stream_id: 13, name: "Athens", description: "Home of Timon"}),
    },
});

function names(...args: Parameters<typeof browse_channels>): string[] {
    return browse_channels(...args).map((channel) => channel.name);
}

it("lists the channels of each tab by name", () => {
    expect(names(state, {tab: "subscribed", filter: ""})).toEqual(["Denmark", "verona"]);
    // A private channel the user may not join is only in "All".
    expect(names(state, {tab: "available", filter: ""})).toEqual(["Athens", "Scotland"]);
    expect(names(state, {tab: "all", filter: ""})).toEqual([
        "Athens",
        "Denmark",
        "Rome",
        "Scotland",
        "verona",
    ]);
});

it("matches names first, then descriptions, and alternatives", () => {
    expect(names(state, {tab: "all", filter: "HOME"})).toEqual(["Athens", "Denmark"]);
    expect(names(state, {tab: "all", filter: "ma"})).toEqual(["Denmark", "Scotland"]);
    expect(names(state, {tab: "all", filter: "rome, ver"})).toEqual(["Rome", "verona"]);
    expect(names(state, {tab: "all", filter: "nothing"})).toEqual([]);
});

it("keeps channels the user just toggled", () => {
    expect(names(state, {tab: "subscribed", filter: "", always_show: new Set([11])})).toEqual([
        "Denmark",
        "Scotland",
        "verona",
    ]);
});

it("lists the channels of a folder, or of no folder", () => {
    const foldered = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", folder_id: 1}),
            10: make_channel({stream_id: 10, name: "verona"}),
        },
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Scotland", folder_id: 2}),
        },
    });
    expect(names(foldered, {tab: "all", filter: "", folder: "any"})).toEqual([
        "Denmark",
        "Scotland",
        "verona",
    ]);
    expect(names(foldered, {tab: "all", filter: "", folder: 1})).toEqual(["Denmark"]);
    expect(names(foldered, {tab: "all", filter: "", folder: "uncategorized"})).toEqual(["verona"]);
});

it("lists archived channels by the archived filter", () => {
    const with_archived = make_app_state({
        ...state,
        archived_channels: {
            20: make_channel({stream_id: 20, name: "Old Denmark", is_archived: true}),
            21: make_channel_info({stream_id: 21, name: "Troy", is_archived: true}),
        },
    });
    expect(names(with_archived, {tab: "all", filter: ""})).toEqual(
        names(state, {tab: "all", filter: ""}),
    );
    expect(names(with_archived, {tab: "all", filter: "", archived: "archived"})).toEqual([
        "Old Denmark",
        "Troy",
    ]);
    expect(names(with_archived, {tab: "subscribed", filter: "", archived: "all"})).toEqual([
        "Denmark",
        "Old Denmark",
        "verona",
    ]);
    expect(names(with_archived, {tab: "available", filter: "", archived: "archived"})).toEqual([
        "Troy",
    ]);
});

it("sorts by subscribers or by weekly traffic, then by name", () => {
    const sized = make_app_state({
        channels: {
            1: make_channel({
                stream_id: 1,
                name: "a",
                subscriber_count: 5,
                stream_weekly_traffic: 0,
            }),
            2: make_channel({
                stream_id: 2,
                name: "b",
                subscriber_count: 9,
                stream_weekly_traffic: null,
            }),
            3: make_channel({
                stream_id: 3,
                name: "c",
                subscriber_count: 5,
                stream_weekly_traffic: 40,
            }),
        },
    });
    expect(names(sized, {tab: "all", filter: "", sort: "subscribers"})).toEqual(["b", "a", "c"]);
    // A channel too new for an estimate goes after those with none.
    expect(names(sized, {tab: "all", filter: "", sort: "weekly_traffic"})).toEqual(["c", "a", "b"]);
    expect(names(sized, {tab: "all", filter: "", sort: "name"})).toEqual(["a", "b", "c"]);
});
