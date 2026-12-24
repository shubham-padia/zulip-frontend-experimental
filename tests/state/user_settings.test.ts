import {describe, expect, it} from "vitest";

import {
    code_of,
    parse_user_setting,
    stream_unreads_count_display_policy_names,
    user_list_style_names,
    web_channel_default_view_names,
    web_home_view_code,
} from "../../src/state/user_settings.ts";

describe("parse_user_setting", () => {
    it.each<[string, number, unknown[]]>([
        ["demote_inactive_streams", 3, ["automatic", "always", "never", "automatic"]],
        ["web_mark_read_on_scroll_policy", 3, ["always", "conversation_only", "never", "always"]],
        [
            "web_stream_unreads_count_display_policy",
            3,
            ["all_channels", "unmuted_channels", "no_channels", "unmuted_channels"],
        ],
        [
            "desktop_icon_count_display",
            4,
            ["all_messages", "dm_mention_followed_topic", "dm_mention", "none", "all_messages"],
        ],
    ])("names the codes of %s, with the default for a newer one", (property, last_code, names) => {
        const codes = Array.from({length: last_code + 1}, (_unused, index) => index + 1);
        expect(codes.map((code) => parse_user_setting(property, code))).toEqual(
            names.map((name) => ({[property]: name})),
        );
    });

    it("leaves out unused settings and values of the wrong type", () => {
        expect(parse_user_setting("enter_sends", true)).toEqual({enter_sends: true});
        expect(parse_user_setting("enter_sends", 1)).toEqual({});
        expect(parse_user_setting("left_side_userlist", true)).toEqual({});
    });
});

describe("code_of", () => {
    it("gives the codes that the API takes", () => {
        expect(code_of(stream_unreads_count_display_policy_names, "no_channels")).toBe(3);
        expect(code_of(user_list_style_names, "with_status")).toBe(2);
        expect(code_of(web_channel_default_view_names, "top_unread_topic")).toBe(4);
    });
});

describe("web_home_view_code", () => {
    it("names Recent conversations as the server does", () => {
        expect(web_home_view_code("recent_topics", 454)).toBe("recent");
        expect(web_home_view_code("recent_topics", 453)).toBe("recent_topics");
        expect(web_home_view_code("inbox", 454)).toBe("inbox");
        expect(web_home_view_code("all_messages", 300)).toBe("all_messages");
    });
});
