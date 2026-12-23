import {expect, it} from "vitest";

import {
    get_channel_folders,
    get_folders_with_accessible_channels,
} from "../../src/state/channel_folders.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";

it("lists the folders in their order, and those with a channel to see", () => {
    const state = make_app_state({
        channels: {},
        archived_channels: {
            9: make_channel_info({stream_id: 9, folder_id: 1, is_archived: true}),
            10: make_channel_info({stream_id: 10, folder_id: 3}),
        },
        channel_folders: {
            1: {id: 1, name: "Frontend", order: 2, is_archived: false},
            2: {id: 2, name: "Backend", order: 1, is_archived: false},
            3: {id: 3, name: "Old", order: 0, is_archived: true},
        },
    });
    expect(get_channel_folders(state).map((folder) => folder.name)).toEqual([
        "Backend",
        "Frontend",
    ]);
    expect(get_folders_with_accessible_channels(state).map((folder) => folder.name)).toEqual([
        "Frontend",
    ]);
});
