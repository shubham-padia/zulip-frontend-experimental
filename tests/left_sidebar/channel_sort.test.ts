import {expect, it} from "vitest";

import {sort_channels} from "../../src/left_sidebar/channel_sort.ts";
import {make_channel} from "../fixtures/app_state.ts";

it("puts pinned channels first, and muted channels last in each group", () => {
    const channels = [
        make_channel({stream_id: 1, name: "muted", is_muted: true}),
        make_channel({stream_id: 2, name: "normal"}),
        make_channel({stream_id: 3, name: "pinned muted", pin_to_top: true, is_muted: true}),
        make_channel({stream_id: 4, name: "pinned", pin_to_top: true}),
    ];
    expect(sort_channels(channels).map((channel) => channel.stream_id)).toEqual([4, 3, 2, 1]);
});

it("sorts by name without regard to case", () => {
    const names = ["zebra", "Apple", "banana", "apple", "Écureuil", "Ecology"];
    const channels = names.map((name, i) => make_channel({stream_id: i, name}));
    expect(sort_channels(channels).map((channel) => channel.name)).toEqual([
        "apple",
        "Apple",
        "banana",
        "Ecology",
        "Écureuil",
        "zebra",
    ]);
});

it("does not change the given list", () => {
    const channels = [
        make_channel({stream_id: 1, name: "b"}),
        make_channel({stream_id: 2, name: "a"}),
    ];
    sort_channels(channels);
    expect(channels.map((channel) => channel.name)).toEqual(["b", "a"]);
});
