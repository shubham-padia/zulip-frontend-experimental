import {expect, it} from "vitest";

import {sort_channel_sections} from "../../src/left_sidebar/channel_sort.ts";
import type {Channel} from "../../src/state/types.ts";
import {make_channel} from "../fixtures/app_state.ts";

function ids(channels: Channel[]): number[] {
    return channels.map((channel) => channel.stream_id);
}

it("puts pinned channels in their own section, and muted channels last", () => {
    const sections = sort_channel_sections([
        make_channel({stream_id: 1, name: "muted", is_muted: true}),
        make_channel({stream_id: 2, name: "normal"}),
        make_channel({stream_id: 3, name: "a pinned muted", pin_to_top: true, is_muted: true}),
        make_channel({stream_id: 4, name: "pinned", pin_to_top: true}),
        make_channel({stream_id: 5, name: "another"}),
    ]);
    expect(ids(sections.pinned)).toEqual([4, 3]);
    expect(ids(sections.normal)).toEqual([5, 2, 1]);
});

it("sorts by name without regard to case", () => {
    const names = ["zebra", "Apple", "banana", "apple", "Écureuil", "Ecology"];
    const channels = names.map((name, i) => make_channel({stream_id: i, name}));
    expect(sort_channel_sections(channels).normal.map((channel) => channel.name)).toEqual([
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
    sort_channel_sections(channels);
    expect(ids(channels)).toEqual([1, 2]);
});
