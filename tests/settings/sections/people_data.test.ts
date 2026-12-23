import {describe, expect, it} from "vitest";

import {
    compare_emails,
    count_users_with_field,
    last_active_or_joined_timestamp,
    user_matches_text,
} from "../../../src/settings/sections/people_data.ts";
import {is_only_owner} from "../../../src/state/permissions.ts";
import {ROLE_MEMBER, ROLE_OWNER} from "../../../src/user_roles.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";

describe("people_data", () => {
    it("counts the active users with a value of a profile field", () => {
        const profile_data = {3: {value: "Rust", rendered_value: null}};
        const state = make_app_state({
            users: {
                8: make_user({user_id: 8, profile_data}),
                9: make_user({user_id: 9, profile_data: {3: {value: "C", rendered_value: null}}}),
                10: make_user({user_id: 10, profile_data, is_active: false}),
                12: make_user({user_id: 12}),
            },
        });
        expect(count_users_with_field(state, 3)).toBe(2);
        expect(count_users_with_field(state, 3, new Set(["Rust"]))).toBe(1);
        expect(count_users_with_field(state, 4)).toBe(0);
    });

    it("finds when a user was last active", () => {
        const state = make_app_state({
            presences: {8: {active_timestamp: 100, idle_timestamp: 200, server_timestamp: 300}},
        });
        expect(last_active_or_joined_timestamp(state, 8)).toBe(200);
        state.users[11]!.date_joined = "1970-01-01T00:01:40Z";
        expect(last_active_or_joined_timestamp(state, 11)).toBeUndefined();
        state.has_all_presences = true;
        expect(last_active_or_joined_timestamp(state, 11)).toBe(100);
        state.users[11]!.date_joined = "";
        expect(last_active_or_joined_timestamp(state, 11)).toBeUndefined();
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
});
