import {expect, it} from "vitest";

import type {ChannelSection} from "../../src/left_sidebar/channel_sort.ts";
import {
    name_matches_search_term,
    sort_channel_sections,
} from "../../src/left_sidebar/channel_sort.ts";
import type {AppState, Channel, ChannelFolder} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";

function make_state(
    channels: Channel[],
    fields: {
        folders?: ChannelFolder[];
        show_folders?: boolean;
        demote?: AppState["user_settings"]["demote_inactive_streams"];
    } = {},
): AppState {
    const state = make_app_state({
        channels: Object.fromEntries(channels.map((channel) => [channel.stream_id, channel])),
        channel_folders: Object.fromEntries(
            (fields.folders ?? []).map((folder) => [folder.id, folder]),
        ),
    });
    state.user_settings.web_left_sidebar_show_channel_folders = fields.show_folders ?? false;
    state.user_settings.demote_inactive_streams = fields.demote ?? "automatic";
    return state;
}

// Each section as its title, then its channels' names, with muted and
// inactive channels after a marker.
function summarize(sections: ChannelSection[]): string[][] {
    return sections.map((section) => [
        `${section.id}: ${section.title}`,
        ...section.channels.map((channel) => channel.name),
        ...section.muted_channels.map((channel) => `muted ${channel.name}`),
        ...section.inactive_channels.map((channel) => `inactive ${channel.name}`),
    ]);
}

it("puts pinned channels first, then the other channels", () => {
    const state = make_state([
        make_channel({stream_id: 1, name: "muted", is_muted: true}),
        make_channel({stream_id: 2, name: "normal"}),
        make_channel({stream_id: 3, name: "a pinned muted", pin_to_top: true, is_muted: true}),
        make_channel({stream_id: 4, name: "pinned", pin_to_top: true}),
        make_channel({stream_id: 5, name: "another"}),
    ]);
    expect(summarize(sort_channel_sections(state))).toEqual([
        ["pinned: Pinned channels", "pinned", "muted a pinned muted"],
        ["normal: Other", "another", "normal", "muted muted"],
    ]);
});

it("calls the channels just Channels when there is no other section", () => {
    const state = make_state([make_channel({stream_id: 1, name: "general"})]);
    expect(summarize(sort_channel_sections(state))).toEqual([["normal: Channels", "general"]]);
    expect(sort_channel_sections(make_state([]))).toEqual([]);
});

it("sorts by name without regard to case", () => {
    const names = ["zebra", "Apple", "banana", "apple", "Écureuil", "Ecology"];
    const state = make_state(names.map((name, i) => make_channel({stream_id: i, name})));
    expect(sort_channel_sections(state)[0]?.channels.map((channel) => channel.name)).toEqual([
        "apple",
        "Apple",
        "banana",
        "Ecology",
        "Écureuil",
        "zebra",
    ]);
});

const folders: ChannelFolder[] = [
    make_channel_folder({id: 1, name: "Engineering", order: 2}),
    make_channel_folder({id: 2, name: "Information", order: 1}),
    make_channel_folder({id: 3, name: "Quiet", order: 0}),
];

function folder_channels(): Channel[] {
    return [
        make_channel({stream_id: 1, name: "devel", folder_id: 1}),
        make_channel({stream_id: 2, name: "errors", folder_id: 1, is_muted: true}),
        make_channel({stream_id: 3, name: "announce", folder_id: 2}),
        make_channel({stream_id: 4, name: "old", folder_id: 3, is_muted: true}),
        make_channel({stream_id: 5, name: "lost", folder_id: 99}),
        make_channel({stream_id: 6, name: "general"}),
        make_channel({stream_id: 7, name: "pinned", folder_id: 1, pin_to_top: true}),
    ];
}

it("groups channels by folder when the user shows folders", () => {
    const state = make_state(folder_channels(), {folders, show_folders: true});
    // Folders with only muted channels come after the other channels.
    expect(summarize(sort_channel_sections(state))).toEqual([
        ["pinned: Pinned channels", "pinned"],
        ["2: Information", "announce"],
        ["1: Engineering", "devel", "muted errors"],
        ["normal: Other", "general", "lost"],
        ["3: Quiet", "muted old"],
    ]);
});

it("ignores folders unless the user shows them", () => {
    const state = make_state(folder_channels(), {folders});
    expect(summarize(sort_channel_sections(state))).toEqual([
        ["pinned: Pinned channels", "pinned"],
        ["normal: Other", "announce", "devel", "general", "lost", "muted errors", "muted old"],
    ]);
});

it("shows a quiet channel with the active ones once the user subscribes to it", () => {
    const channels = [
        make_channel({stream_id: 1, name: "quiet", is_recently_active: false}),
        make_channel({
            stream_id: 2,
            name: "quiet but new",
            is_recently_active: false,
            is_newly_subscribed: true,
        }),
    ];
    expect(summarize(sort_channel_sections(make_state(channels, {demote: "always"})))).toEqual([
        ["normal: Channels", "quiet but new", "inactive quiet"],
    ]);
});

it("demotes inactive channels as the user's setting says", () => {
    const channels = [
        make_channel({stream_id: 1, name: "active"}),
        make_channel({stream_id: 2, name: "quiet", is_recently_active: false}),
        make_channel({
            stream_id: 3,
            name: "quiet muted",
            is_recently_active: false,
            is_muted: true,
        }),
        make_channel({
            stream_id: 4,
            name: "quiet pinned",
            is_recently_active: false,
            pin_to_top: true,
        }),
    ];
    expect(summarize(sort_channel_sections(make_state(channels, {demote: "always"})))).toEqual([
        ["pinned: Pinned channels", "quiet pinned"],
        ["normal: Other", "active", "inactive quiet", "inactive quiet muted"],
    ]);
    expect(summarize(sort_channel_sections(make_state(channels, {demote: "never"})))).toEqual([
        ["pinned: Pinned channels", "quiet pinned"],
        ["normal: Other", "active", "quiet", "muted quiet muted"],
    ]);
    // Automatic demotion starts at 20 channels.
    expect(summarize(sort_channel_sections(make_state(channels)))[1]).toEqual([
        "normal: Other",
        "active",
        "quiet",
        "muted quiet muted",
    ]);
    const many = [
        ...channels,
        ...Array.from({length: 16}, (_, i) => make_channel({stream_id: 10 + i, name: `c${i}`})),
    ];
    expect(sort_channel_sections(make_state(many))[1]?.inactive_channels).toHaveLength(2);
});

it("filters channels by the words of their names", () => {
    const state = make_state(
        [
            make_channel({stream_id: 1, name: "design-team"}),
            make_channel({stream_id: 2, name: "team lunch"}),
            make_channel({stream_id: 3, name: "random"}),
        ],
        {},
    );
    expect(summarize(sort_channel_sections(state, "team"))).toEqual([
        ["normal: Channels", "design-team", "team lunch"],
    ]);
    expect(summarize(sort_channel_sections(state, "te de"))).toEqual([
        ["normal: Channels", "design-team"],
    ]);
    expect(sort_channel_sections(state, "eam")).toEqual([]);
    // A channel can also match by one of its topics.
    expect(
        summarize(sort_channel_sections(state, "zzz", (channel) => channel.stream_id === 3)),
    ).toEqual([["normal: Channels", "random"]]);
});

it("keeps every channel of a section whose title matches", () => {
    const state = make_state(folder_channels(), {folders, show_folders: true});
    expect(summarize(sort_channel_sections(state, "engineering"))).toEqual([
        ["pinned: Pinned channels", "pinned"],
        ["1: Engineering", "devel", "muted errors"],
    ]);
    expect(summarize(sort_channel_sections(state, "pinned"))).toEqual([
        ["pinned: Pinned channels", "pinned"],
    ]);
    expect(summarize(sort_channel_sections(state, "other"))).toEqual([
        ["normal: Other", "general", "lost"],
    ]);
    // Several titles can be separated by commas.
    expect(summarize(sort_channel_sections(state, "pinned, other"))).toEqual([
        ["pinned: Pinned channels", "pinned"],
        ["normal: Other", "general", "lost"],
    ]);
    // Without other sections in the matches, these are "Channels".
    expect(summarize(sort_channel_sections(state, "general"))).toEqual([
        ["normal: Channels", "general"],
    ]);
    // "Channels" matches every channel, with other sections or not.
    expect(summarize(sort_channel_sections(state, "chan"))).toEqual(
        summarize(sort_channel_sections(state)),
    );
    const unsorted = make_state([
        make_channel({stream_id: 1, name: "devel"}),
        make_channel({stream_id: 2, name: "errors"}),
    ]);
    expect(summarize(sort_channel_sections(unsorted, "chan"))).toEqual([
        ["normal: Channels", "devel", "errors"],
    ]);
});

it("matches names across separators", () => {
    expect(name_matches_search_term("design/team_notes", "team notes")).toBe(true);
    expect(name_matches_search_term("design team", "design-te")).toBe(true);
    expect(name_matches_search_term("design", "sign")).toBe(false);
});
