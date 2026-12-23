import {expect, it} from "vitest";

import {read_channels, read_default_channel_ids} from "../../../src/settings/api/channels.ts";

it("reads every channel by name, skipping ones of another shape", () => {
    const channel = (stream_id: number, name: string): Record<string, unknown> => ({
        stream_id,
        name,
        invite_only: false,
        is_web_public: false,
    });
    expect(
        read_channels({
            streams: [channel(1, "verona"), {stream_id: 2}, channel(3, "Denmark")],
        }).map((item) => item.name),
    ).toEqual(["Denmark", "verona"]);
    expect(read_channels({})).toEqual([]);
});

it("reads the channels that new users start in", () => {
    expect(read_default_channel_ids({realm_default_streams: [3, 1]})).toEqual([3, 1]);
    expect(read_default_channel_ids({})).toEqual([]);
});
