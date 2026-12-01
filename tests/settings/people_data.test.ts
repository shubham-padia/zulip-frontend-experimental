import {describe, expect, it} from "vitest";

import {
    EMBEDDED_BOT,
    GENERIC_BOT,
    INCOMING_WEBHOOK_BOT,
    OUTGOING_WEBHOOK_BOT,
    ROLE_ADMINISTRATOR,
    ROLE_GUEST,
    ROLE_MEMBER,
    ROLE_MODERATOR,
    ROLE_OWNER,
    bot_type_name,
    compare_emails,
    format_last_active,
    is_only_owner,
    last_active_timestamp,
    next_sort,
    read_system_bot_ids,
    read_user_details,
    role_name,
    sorted_by,
    user_matches_text,
} from "../../src/settings/sections/people_data.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";

describe("people_data", () => {
    it("names roles and bot types", () => {
        expect(
            [ROLE_OWNER, ROLE_ADMINISTRATOR, ROLE_MODERATOR, ROLE_MEMBER, ROLE_GUEST].map((role) =>
                role_name(role),
            ),
        ).toEqual(["Owner", "Administrator", "Moderator", "Member", "Guest"]);
        expect(
            [GENERIC_BOT, INCOMING_WEBHOOK_BOT, OUTGOING_WEBHOOK_BOT, EMBEDDED_BOT, null].map(
                (type) => bot_type_name(type),
            ),
        ).toEqual([
            "Generic bot",
            "Incoming webhook",
            "Outgoing webhook",
            "Embedded bot",
            "Generic bot",
        ]);
    });

    it("reads the details of active and deactivated users", () => {
        const details = read_user_details({
            realm_users: [
                {
                    user_id: 8,
                    date_joined: "2026-01-02T00:00:00Z",
                    profile_data: {"3": {value: "Rust", rendered_value: "<p>Rust</p>"}},
                },
                {user_id: "bad"},
            ],
            realm_non_active_users: [{user_id: 9, is_imported_stub: true}],
        });
        expect(details.get(8)).toEqual({
            date_joined: "2026-01-02T00:00:00Z",
            is_imported_stub: false,
            profile_data: {"3": "Rust"},
        });
        expect(details.get(9)).toEqual({
            date_joined: undefined,
            is_imported_stub: true,
            profile_data: {},
        });
        expect(details.size).toBe(2);
        expect(read_user_details({realm_users: {}}).size).toBe(0);
    });

    it("reads the system bots", () => {
        expect(read_system_bot_ids({cross_realm_bots: [{user_id: 1}, {user_id: 2}]})).toEqual(
            new Set([1, 2]),
        );
        expect(read_system_bot_ids({})).toEqual(new Set());
    });

    it("finds when a user was last active", () => {
        const state = make_app_state({
            presences: {8: {active_timestamp: 100, idle_timestamp: 200, server_timestamp: 300}},
        });
        expect(last_active_timestamp(state, 8, undefined)).toBe(200);
        const joined = {
            date_joined: "1970-01-01T00:01:40Z",
            is_imported_stub: false,
            profile_data: {},
        };
        expect(last_active_timestamp(state, 11, joined)).toBe(100);
        expect(last_active_timestamp(state, 11, undefined)).toBeUndefined();
        expect(
            last_active_timestamp(state, 11, {...joined, date_joined: "not a date"}),
        ).toBeUndefined();
    });

    it("formats the last active date", () => {
        const now = new Date(2026, 11, 1, 12);
        expect(format_last_active(undefined, now)).toBe("");
        expect(format_last_active(now.getTime() / 1000, now)).toBe("Today");
    });

    it("filters and sorts users", () => {
        const hamlet = make_user({
            user_id: 8,
            full_name: "King Hamlet",
            delivery_email: "hamlet@zulip.com",
        });
        const hidden = make_user({user_id: 9, full_name: "Ophelia", delivery_email: null});
        const other_hidden = make_user({user_id: 10, full_name: "Bard", delivery_email: null});
        expect(user_matches_text(hamlet, " HAMLET@ ")).toBe(true);
        expect(user_matches_text(hamlet, "king")).toBe(true);
        expect(user_matches_text(hidden, "zulip")).toBe(false);
        expect(compare_emails(hamlet, hidden)).toBe(-1);
        expect(compare_emails(hidden, hamlet)).toBe(1);
        expect(compare_emails(hidden, other_hidden)).toBeGreaterThan(0);
        expect(
            compare_emails(hamlet, make_user({user_id: 1, delivery_email: "aaron@zulip.com"})),
        ).toBeGreaterThan(0);
    });

    it("knows the only owner", () => {
        const state = make_app_state({
            users: {
                1: make_user({user_id: 1, role: ROLE_OWNER}),
                2: make_user({user_id: 2, role: ROLE_OWNER, is_bot: true}),
                3: make_user({user_id: 3, role: ROLE_OWNER, is_active: false}),
                4: make_user({user_id: 4, role: ROLE_MEMBER}),
            },
        });
        expect(is_only_owner(state, 1)).toBe(true);
        expect(is_only_owner(state, 4)).toBe(false);
        state.users[5] = make_user({user_id: 5, role: ROLE_OWNER});
        expect(is_only_owner(state, 1)).toBe(false);
    });

    it("sorts by a column and reverses it", () => {
        const sort = next_sort({key: "name", direction: "ascending"}, "name");
        expect(sort).toEqual({key: "name", direction: "descending"});
        expect(next_sort(sort, "name").direction).toBe("ascending");
        expect(next_sort(sort, "email")).toEqual({key: "email", direction: "ascending"});
        expect(sorted_by([2, 1, 3], (a, b) => a - b, "ascending")).toEqual([1, 2, 3]);
        expect(sorted_by([2, 1, 3], (a, b) => a - b, "descending")).toEqual([3, 2, 1]);
    });
});
