import {expect, it} from "vitest";

import {privacy_description, privacy_label} from "../../src/channels/channel_privacy_names.ts";

it("names and describes who can access a channel", () => {
    expect([privacy_label("web_public"), privacy_description("web_public")]).toEqual([
        "Web-public",
        "Anyone on the internet can view",
    ]);
    expect([privacy_label("public"), privacy_description("public")]).toEqual([
        "Public",
        "Everyone except guests can view and join",
    ]);
    expect([privacy_label("private"), privacy_description("private")]).toEqual([
        "Private",
        "Requires permission to view and join",
    ]);
});
