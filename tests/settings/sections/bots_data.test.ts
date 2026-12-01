import {describe, expect, it} from "vitest";

import {
    allowed_bot_types,
    bot_short_name,
    bot_type_label,
    can_download_zuliprc,
    can_manage_bot,
    is_valid_bot_short_name,
    list_bots,
    outgoing_webhook_service,
    realm_bot,
    zuliprc_content,
} from "../../../src/settings/sections/bots_data.ts";
import {make_app_state, make_user} from "../../fixtures/app_state.ts";

function bots_state(role = 400): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {
            11: make_user({user_id: 11, full_name: "Iago", role}),
            12: make_user({user_id: 12, full_name: "Othello"}),
            30: make_user({user_id: 30, is_bot: true, bot_type: 1, bot_owner_id: 11}),
            31: make_user({
                user_id: 31,
                is_bot: true,
                bot_type: 2,
                bot_owner_id: 11,
                is_active: false,
            }),
            32: make_user({user_id: 32, is_bot: true, bot_type: 3, bot_owner_id: 12}),
            // Notification Bot.
            33: make_user({user_id: 33, is_bot: true, bot_type: 1}),
        },
        settings_data: {
            cross_realm_bots: [{user_id: 33}],
            realm_bots: [
                {user_id: 30, api_key: "abc"},
                {
                    user_id: 32,
                    services: [{base_url: "https://example.com/bot", interface: 1, token: "t"}],
                },
            ],
        },
    });
}

describe("bot_type_label", () => {
    it("names each bot type", () => {
        expect([1, 2, 3, 4, 9, null].map((type) => bot_type_label(type))).toEqual([
            "Generic bot",
            "Incoming webhook",
            "Outgoing webhook",
            "Embedded bot",
            "",
            "",
        ]);
    });
});

describe("list_bots", () => {
    it("lists the user's or every bot, active or not, without system bots", () => {
        const state = bots_state();
        const ids = (scope: "your" | "all", active: boolean): number[] =>
            list_bots(state, scope, active).map((bot) => bot.user_id);
        expect(ids("your", true)).toEqual([30]);
        expect(ids("your", false)).toEqual([31]);
        expect(ids("all", true)).toEqual([30, 32]);
    });

    it("works without cross_realm_bots", () => {
        const state = bots_state();
        state.settings_data = {};
        expect(list_bots(state, "all", true).map((bot) => bot.user_id)).toEqual([30, 32, 33]);
    });
});

describe("permissions", () => {
    it("lets owners and administrators manage a bot", () => {
        const member = bots_state();
        expect(can_manage_bot(member, member.users[30]!)).toBe(true);
        expect(can_manage_bot(member, member.users[32]!)).toBe(false);
        const admin = bots_state(200);
        expect(can_manage_bot(admin, admin.users[32]!)).toBe(true);
    });

    it("lets the owner download a generic bot's zuliprc", () => {
        const state = bots_state(200);
        expect(can_download_zuliprc(state, state.users[30]!)).toBe(true);
        expect(can_download_zuliprc(state, state.users[31]!)).toBe(false);
        expect(can_download_zuliprc(state, state.users[32]!)).toBe(false);
    });

    it("allows bot types from the group settings", () => {
        const state = bots_state();
        expect(allowed_bot_types(state)).toEqual([]);
        state.settings_data["realm_can_create_write_only_bots_group"] = {
            direct_members: [11],
            direct_subgroups: [],
        };
        expect(allowed_bot_types(state)).toEqual([2]);
        state.settings_data["realm_can_create_bots_group"] = {
            direct_members: [11],
            direct_subgroups: [],
        };
        expect(allowed_bot_types(state)).toEqual([1, 2, 3]);
    });
});

describe("realm_bots", () => {
    it("finds a bot and its outgoing webhook service", () => {
        const state = bots_state();
        expect(realm_bot(state, 30)?.api_key).toBe("abc");
        expect(realm_bot(state, 99)).toBeUndefined();
        expect(outgoing_webhook_service(state, 32)?.base_url).toBe("https://example.com/bot");
        expect(outgoing_webhook_service(state, 30)).toBeUndefined();
    });
});

describe("zuliprc_content", () => {
    it("writes the api section, with the token if any", () => {
        expect(zuliprc_content({email: "a-bot@zulip.com", api_key: "k", site: "http://x"})).toBe(
            "[api]\nemail=a-bot@zulip.com\nkey=k\nsite=http://x\n",
        );
        expect(zuliprc_content({email: "a@z", api_key: "k", site: "http://x", token: "t"})).toBe(
            "[api]\nemail=a@z\nkey=k\nsite=http://x\ntoken=t\n",
        );
    });
});

describe("short names", () => {
    it("takes the part before -bot@", () => {
        expect(bot_short_name("helper-bot@zulip.com")).toBe("helper");
        expect(bot_short_name("notification@zulip.com")).toBe("notification");
    });

    it("validates as an email's local part", () => {
        expect(is_valid_bot_short_name("my.bot_1")).toBe(true);
        expect(is_valid_bot_short_name("my bot")).toBe(false);
        expect(is_valid_bot_short_name("a..b")).toBe(false);
        expect(is_valid_bot_short_name("")).toBe(false);
    });
});
