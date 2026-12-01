import {expect, it} from "vitest";

import {channels_tab_hash, parse_channels_hash} from "../../src/channels/channels_route.ts";

it("parses the web app's Channels overlay URLs", () => {
    expect(parse_channels_hash("#channels/subscribed")).toEqual({kind: "list", tab: "subscribed"});
    expect(parse_channels_hash("#channels/available")).toEqual({kind: "list", tab: "available"});
    expect(parse_channels_hash("#channels/all")).toEqual({kind: "list", tab: "all"});
    expect(parse_channels_hash("#streams/all")).toEqual({kind: "list", tab: "all"});
    expect(parse_channels_hash("#channels/new")).toEqual({kind: "new"});
    expect(parse_channels_hash("#channels/42/Denmark/general")).toEqual({
        kind: "channel",
        channel_id: 42,
    });
    for (const hash of ["#channels", "#channels/", "#channels/notsubscribed", "#streams"]) {
        expect(parse_channels_hash(hash)).toEqual({kind: "list", tab: "subscribed"});
    }
    for (const hash of ["", "#feed", "#narrow/channel/42", "#channelsx/all", "#settings"]) {
        expect(parse_channels_hash(hash)).toBeUndefined();
    }
    expect(channels_tab_hash("available")).toBe("#channels/available");
});
