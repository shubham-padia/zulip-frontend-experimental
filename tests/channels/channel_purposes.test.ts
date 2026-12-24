import {expect, it} from "vitest";

import {
    available_purposes,
    purpose_group_settings,
    purpose_privacy,
    purpose_with_privacy,
} from "../../src/channels/channel_purposes.ts";
import {make_system_group, system_group_ids} from "../fixtures/example_group.ts";

const {nobody, moderators, everyone} = system_group_ids;

it("offers what the user may create", () => {
    expect(available_purposes(["public", "private", "web_public"])).toEqual([
        "team",
        "announcements",
        "questions",
        "private_channel",
        "web_public_channel",
    ]);
    expect(available_purposes(["private"])).toEqual(["private_channel"]);
});

it("knows who can access a channel for each purpose", () => {
    expect(purpose_privacy("team")).toBe("public");
    expect(purpose_privacy("announcements")).toBe("public");
    expect(purpose_privacy("questions")).toBe("public");
    expect(purpose_privacy("private_channel")).toBe("private");
    expect(purpose_privacy("web_public_channel")).toBe("web_public");
});

it("follows the access, except for announcements and questions", () => {
    expect(purpose_with_privacy(undefined, undefined)).toBe("team");
    expect(purpose_with_privacy("private_channel", "public")).toBe("team");
    expect(purpose_with_privacy("team", "private")).toBe("private_channel");
    expect(purpose_with_privacy("team", "web_public")).toBe("web_public_channel");
    expect(purpose_with_privacy("announcements", "private")).toBe("announcements");
    expect(purpose_with_privacy("questions", "web_public")).toBe("questions");
});

it("changes only the permission that the purpose is about", () => {
    const state = {
        user_groups: {...make_system_group("moderators"), ...make_system_group("everyone")},
    };
    const defaults = {
        can_send_message_group: everyone,
        can_resolve_topics_group: nobody,
        can_administer_channel_group: nobody,
    };
    expect(purpose_group_settings("team", defaults, state)).toEqual({
        can_send_message_group: everyone,
        can_resolve_topics_group: nobody,
    });
    expect(purpose_group_settings("announcements", defaults, state)).toEqual({
        can_send_message_group: moderators,
        can_resolve_topics_group: nobody,
    });
    expect(purpose_group_settings("questions", defaults, state)).toEqual({
        can_send_message_group: everyone,
        can_resolve_topics_group: everyone,
    });
});

it("sets nothing that the server does not have or the user may not set", () => {
    expect(purpose_group_settings("questions", {}, {user_groups: {}})).toEqual({});
    expect(
        purpose_group_settings(
            "announcements",
            {can_send_message_group: everyone},
            {user_groups: {}},
        ),
    ).toEqual({can_send_message_group: everyone});
});
