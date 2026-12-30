import {expect, it} from "vitest";

import type {ChannelChoiceSection} from "../../src/channels/channel_choice_sections.ts";
import {
    filter_channel_choice_sections,
    get_channel_choice_sections,
} from "../../src/channels/channel_choice_sections.ts";
import type {AppState, ChannelInfo} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";

const rome = make_channel_info({stream_id: 20, name: "Rome"});
const athens = make_channel_info({stream_id: 21, name: "Athens"});

function make_state(): AppState {
    const channels = [
        make_channel({stream_id: 1, name: "zebra", folder_id: 7}),
        make_channel({stream_id: 2, name: "design", folder_id: 7, is_muted: true}),
        make_channel({stream_id: 3, name: "mobile", folder_id: 7}),
        make_channel({stream_id: 4, name: "social"}),
        make_channel({stream_id: 5, name: "announce", pin_to_top: true}),
        make_channel({stream_id: 6, name: "archive", is_recently_active: false}),
    ];
    const state = make_app_state({
        channels: Object.fromEntries(channels.map((channel) => [channel.stream_id, channel])),
        channel_folders: {7: make_channel_folder({id: 7, name: "Product"})},
    });
    state.user_settings.web_left_sidebar_show_channel_folders = true;
    state.user_settings.demote_inactive_streams = "always";
    return state;
}

function summarize(sections: ChannelChoiceSection[]): string[][] {
    return sections.map((section) => [
        `${section.id}: ${section.title}`,
        ...section.channels.map((channel) => channel.name),
    ]);
}

function all_channels(state: AppState): ChannelInfo[] {
    return [...Object.values(state.channels), rome, athens];
}

it("orders the channels as the left sidebar, then those not subscribed to", () => {
    const state = make_state();
    expect(summarize(get_channel_choice_sections(state, all_channels(state)))).toEqual([
        ["pinned: Pinned channels", "announce"],
        // The muted channel comes after the others of its folder.
        ["7: Product", "mobile", "zebra", "design"],
        // So does an inactive one.
        ["normal: Other", "social", "archive"],
        ["not_subscribed: Not subscribed", "Rome", "Athens"],
    ]);
});

it("leaves out channels that are not offered, and sections without any", () => {
    const state = make_state();
    const offered = [state.channels[3]!, state.channels[4]!];
    expect(summarize(get_channel_choice_sections(state, offered))).toEqual([
        ["7: Product", "mobile"],
        ["normal: Other", "social"],
    ]);
});

it("filters by a part of the name", () => {
    const state = make_state();
    const sections = get_channel_choice_sections(state, all_channels(state));
    expect(summarize(filter_channel_choice_sections(sections, " ME "))).toEqual([
        ["not_subscribed: Not subscribed", "Rome"],
    ]);
    expect(filter_channel_choice_sections(sections, "")).toEqual(sections);
    expect(filter_channel_choice_sections(sections, "paris")).toEqual([]);
});
