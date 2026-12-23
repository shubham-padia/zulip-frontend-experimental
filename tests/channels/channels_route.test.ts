import {expect, it} from "vitest";

import {
    channels_settings_edit_url,
    channels_settings_section_url,
    new_channel_in_folder_hash,
    parse_channels_hash,
} from "../../src/channels/channels_route.ts";

it("parses the web app's Channels overlay URLs", () => {
    expect(parse_channels_hash("#channels/subscribed")).toEqual({kind: "list", tab: "subscribed"});
    expect(parse_channels_hash("#channels/available")).toEqual({kind: "list", tab: "available"});
    expect(parse_channels_hash("#channels/all")).toEqual({kind: "list", tab: "all"});
    expect(parse_channels_hash("#streams/all")).toEqual({kind: "list", tab: "all"});
    expect(parse_channels_hash("#channels/new")).toEqual({kind: "new"});
    expect(new_channel_in_folder_hash(3)).toBe("#channels/folders/3/new");
    expect(parse_channels_hash("#channels/folders/3/new")).toEqual({kind: "new", folder_id: 3});
    for (const hash of ["#channels/folders", "#channels/folders/3", "#channels/folders/x/new"]) {
        expect(parse_channels_hash(hash)).toEqual({kind: "list", tab: "subscribed"});
    }
    expect(parse_channels_hash("#channels/42/Denmark/subscribers")).toEqual({
        kind: "channel",
        channel_id: 42,
        tab: "subscribers",
    });
    for (const hash of ["#channels/42", "#channels/42/Denmark", "#channels/42/Denmark/other"]) {
        expect(parse_channels_hash(hash)).toEqual({
            kind: "channel",
            channel_id: 42,
            tab: "general",
        });
    }
    for (const hash of ["#channels", "#channels/", "#channels/notsubscribed", "#streams"]) {
        expect(parse_channels_hash(hash)).toEqual({kind: "list", tab: "subscribed"});
    }
    for (const hash of ["", "#feed", "#narrow/channel/42", "#channelsx/all", "#settings"]) {
        expect(parse_channels_hash(hash)).toBeUndefined();
    }
    expect(channels_settings_section_url("available")).toBe("#channels/available");
    expect(channels_settings_edit_url({stream_id: 42, name: "Den mark"}, "personal")).toBe(
        "#channels/42/Den.20mark/personal",
    );
});
