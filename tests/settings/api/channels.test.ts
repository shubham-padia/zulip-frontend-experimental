import {expect, it} from "vitest";

import {read_default_channel_ids} from "../../../src/settings/api/channels.ts";

it("reads the channels that new users start in", () => {
    expect(read_default_channel_ids({realm_default_streams: [3, 1]})).toEqual([3, 1]);
    expect(read_default_channel_ids({})).toEqual([]);
});
