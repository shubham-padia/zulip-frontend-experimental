import {describe, expect, it} from "vitest";

import {
    can_direct_message,
    last_seen_status,
    needs_presence_fetch,
    profile_field_values,
    profile_long_text_fields,
    profile_summary_fields,
    user_card_role_text,
    user_local_time,
    user_mention_syntax,
} from "../../src/popovers/user_card_data.ts";
import type {CustomProfileField} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

// 2025-11-30 11:00 UTC.
const now_seconds = 1_764_500_400;
const now = new Date(now_seconds * 1000);

function field(fields: Partial<CustomProfileField> & {id: number}): CustomProfileField {
    return {
        type: 1,
        order: fields.id,
        name: `Field ${fields.id}`,
        field_data: "",
        display_in_profile_summary: true,
        required: false,
        ...fields,
    };
}

describe("last_seen_status", () => {
    const state = make_app_state({
        presences: {
            8: {
                active_timestamp: now_seconds - 30,
                idle_timestamp: undefined,
                server_timestamp: now_seconds,
            },
        },
    });
    const ago = (seconds: number | undefined): string =>
        last_seen_status(
            {
                ...state,
                presences:
                    seconds === undefined
                        ? {}
                        : {
                              12: {
                                  active_timestamp: now_seconds - seconds,
                                  idle_timestamp: undefined,
                                  server_timestamp: now_seconds,
                              },
                          },
            },
            12,
            now,
        );

    it("says when the user was last active, as Zulip does", () => {
        expect(last_seen_status(state, 8, now)).toBe("Active now");
        expect(last_seen_status(state, 11, now)).toBe("Active now");
        expect(ago(undefined)).toBe("Not active in the last year");
        expect(ago(5 * 60)).toBe("Active 5 minutes ago");
        expect(ago(65 * 60)).toBe("Active an hour ago");
        expect(ago(5 * 60 * 60)).toBe("Active 5 hours ago");
        expect(ago(30 * 60 * 60)).toBe("Active yesterday");
        expect(ago(10 * 24 * 60 * 60)).toBe("Active 10 days ago");
        expect(ago(200 * 24 * 60 * 60)).toBe("Active May 14");
        expect(ago(400 * 24 * 60 * 60)).toBe("Active Oct 26, 2024");
    });

    it("does not take an offline user's idle clients for activity", () => {
        const days_ago = (days: number): number => now_seconds - days * 24 * 60 * 60;
        const offline_state = make_app_state({
            presences: {
                12: {
                    active_timestamp: undefined,
                    idle_timestamp: days_ago(2),
                    server_timestamp: now_seconds,
                },
            },
        });
        offline_state.users[12]!.date_joined = new Date(days_ago(20) * 1000).toISOString();
        expect(last_seen_status(offline_state, 12, now)).toBe("Active 20 days ago");
        offline_state.presences[12]!.active_timestamp = days_ago(10);
        expect(last_seen_status(offline_state, 12, now)).toBe("Active 10 days ago");
    });

    it("says an unclaimed imported account was not activated", () => {
        const stub_state = make_app_state();
        stub_state.users[12]!.is_imported_stub = true;
        expect(last_seen_status(stub_state, 12, now)).toBe("Imported account not activated");
    });

    it("says idle for an idle user", () => {
        const idle_state = make_app_state({
            presences: {
                8: {
                    active_timestamp: now_seconds - 1000,
                    idle_timestamp: now_seconds - 10,
                    server_timestamp: now_seconds,
                },
            },
        });
        expect(last_seen_status(idle_state, 8, now)).toBe("Idle");
    });
});

describe("user_local_time", () => {
    it("formats the time in the user's time zone", () => {
        expect(user_local_time({timezone: "Asia/Kolkata"}, now, false)).toBe("4:30 PM");
        expect(user_local_time({timezone: "Asia/Kolkata"}, now, true)).toBe("16:30");
        expect(user_local_time({timezone: ""}, now, false)).toBeUndefined();
        expect(user_local_time({timezone: "Not/A_zone"}, now, false)).toBeUndefined();
    });
});

describe("user_mention_syntax", () => {
    it("adds the user id for a duplicate name, and is silent for a deactivated user", () => {
        const state = make_app_state();
        expect(user_mention_syntax(state, state.users[8]!)).toBe("@**King Hamlet**");
        const twin = make_user({user_id: 30, full_name: "King Hamlet"});
        const with_twin = {users: {...state.users, 30: twin}};
        expect(user_mention_syntax(with_twin, twin)).toBe("@**King Hamlet|30**");
        expect(user_mention_syntax(state, {...state.users[12]!, is_active: false})).toBe(
            "@_**Othello, the Moor of Venice**",
        );
    });
});

describe("user_card_role_text", () => {
    it("names the role, and a bot's only when it is not a member's", () => {
        const user = make_user({user_id: 40});
        expect(user_card_role_text({...user, role: 300})).toBe("Moderator");
        expect(user_card_role_text({...user, is_bot: true})).toBe("Bot");
        expect(user_card_role_text({...user, is_bot: true, role: 200})).toBe("Bot (administrator)");
        expect(user_card_role_text({...user, is_bot: true, is_system_bot: true})).toBe(
            "System bot",
        );
    });
});

describe("profile_summary_fields", () => {
    it("shows the summary fields with values, formatted by type", () => {
        const state = make_app_state({
            custom_profile_fields: [
                field({id: 1, name: "Phone"}),
                field({id: 2, type: 2, name: "Biography"}),
                field({
                    id: 3,
                    type: 3,
                    name: "Editor",
                    field_data: JSON.stringify({0: {text: "Vim", order: "1"}}),
                }),
                field({id: 4, type: 4, name: "Birthday"}),
                field({id: 5, type: 5, name: "Website"}),
                field({id: 6, type: 6, name: "Mentor"}),
                field({id: 7, name: "Hidden", display_in_profile_summary: false}),
                field({id: 8, name: "Empty"}),
                field({id: 9, type: 5, name: "Not a link"}),
                field({id: 10, type: 3, name: "Broken options", field_data: "{"}),
                field({id: 11, type: 7, name: "GitHub", field_data: '{"subtype":"github"}'}),
                field({
                    id: 12,
                    type: 7,
                    name: "Wiki",
                    field_data:
                        '{"subtype":"custom","url_pattern":"https://wiki.example/%(username)s"}',
                }),
                field({id: 13, type: 7, name: "No pattern", field_data: '{"subtype":"x"}'}),
                field({id: 14, type: 7, name: "Broken account", field_data: "{"}),
                field({id: 15, type: 6, name: "Broken users"}),
                field({id: 16, type: 8, name: "Pronouns"}),
            ],
        });
        const user = make_user({
            user_id: 40,
            profile_data: {
                1: {value: "+1 555", rendered_value: null},
                2: {value: "Long text", rendered_value: null},
                3: {value: "0", rendered_value: null},
                4: {value: "2000-01-31", rendered_value: null},
                5: {value: "https://zulip.com", rendered_value: null},
                6: {value: "[8,12]", rendered_value: null},
                7: {value: "secret", rendered_value: null},
                8: {value: "", rendered_value: null},
                9: {value: "ftp://example.com", rendered_value: null},
                10: {value: "1", rendered_value: null},
                11: {value: "octocat", rendered_value: null},
                12: {value: "Ada", rendered_value: null},
                13: {value: "someone", rendered_value: null},
                14: {value: "who", rendered_value: null},
                15: {value: "me", rendered_value: null},
                16: {value: "they/them", rendered_value: null},
            },
        });
        expect(
            profile_summary_fields(state, user).map(({field_id, name, text, url}) => ({
                field_id,
                name,
                text,
                url,
            })),
        ).toEqual([
            {field_id: 1, name: "Phone", text: "+1 555", url: undefined},
            {field_id: 3, name: "Editor", text: "Vim", url: undefined},
            {field_id: 4, name: "Birthday", text: "Jan 31, 2000", url: undefined},
            {field_id: 5, name: "Website", text: "https://zulip.com", url: "https://zulip.com"},
            {
                field_id: 6,
                name: "Mentor",
                text: "King Hamlet and Othello, the Moor of Venice",
                url: undefined,
            },
            {field_id: 9, name: "Not a link", text: "ftp://example.com", url: undefined},
            {field_id: 10, name: "Broken options", text: "1", url: undefined},
            {field_id: 11, name: "GitHub", text: "octocat", url: "https://github.com/octocat"},
            {field_id: 12, name: "Wiki", text: "Ada", url: "https://wiki.example/Ada"},
            {field_id: 13, name: "No pattern", text: "someone", url: undefined},
            {field_id: 14, name: "Broken account", text: "who", url: undefined},
            {field_id: 15, name: "Broken users", text: "me", url: undefined},
            {field_id: 16, name: "Pronouns", text: "they/them", url: undefined},
        ]);
        expect(profile_long_text_fields(state, user).map((value) => value.name)).toEqual([
            "Biography",
        ]);
        const values = profile_field_values(state, user);
        expect(values.find((value) => value.field_id === 6)?.user_ids).toEqual([8, 12]);
        expect(values.find((value) => value.field_id === 2)).toMatchObject({
            text: "Long text",
            rendered_value: undefined,
        });
    });
});

describe("needs_presence_fetch", () => {
    it("is only for people of whom the client knows no activity", () => {
        const state = make_app_state();
        const othello = state.users[12]!;
        expect(needs_presence_fetch(state, othello)).toBe(true);
        expect(needs_presence_fetch({...state, is_spectator: true}, othello)).toBe(false);
        for (const fields of [{is_active: false}, {is_bot: true}, {is_imported_stub: true}]) {
            expect(needs_presence_fetch(state, {...othello, ...fields})).toBe(false);
        }
        const presence = {
            active_timestamp: now_seconds - 1000,
            idle_timestamp: undefined,
            server_timestamp: now_seconds,
        };
        expect(needs_presence_fetch({...state, presences: {12: presence}}, othello)).toBe(false);
    });
});

describe("can_direct_message", () => {
    it("asks for the permission of either, except for bots and oneself", () => {
        const allowed = (member_ids: number[]): ReturnType<typeof make_app_state> => {
            const state = make_app_state({
                user_groups: make_system_group("everyone", {members: member_ids}),
            });
            state.realm.realm_direct_message_permission_group = system_group_ids.everyone;
            return state;
        };
        const {users} = make_app_state();
        expect(can_direct_message(allowed([11]), users[8]!)).toBe(true);
        expect(can_direct_message(allowed([8]), users[8]!)).toBe(true);
        expect(can_direct_message(allowed([12]), users[8]!)).toBe(false);
        expect(can_direct_message(allowed([]), users[11]!)).toBe(true);
        expect(can_direct_message(allowed([]), {...users[8]!, is_bot: true})).toBe(true);
    });
});
