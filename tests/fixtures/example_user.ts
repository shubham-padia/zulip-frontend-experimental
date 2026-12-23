// Example users, with the defaults of web/tests/lib/example_user.cjs
// in zulip/zulip.

import type {User} from "../../src/state/types.ts";

export function make_user(fields: Partial<User> & {user_id: number}): User {
    return {
        full_name: `User ${fields.user_id}`,
        email: `user${fields.user_id}@zulip.com`,
        avatar_url: null,
        avatar_version: 1,
        is_bot: false,
        is_active: true,
        is_guest: false,
        role: 400,
        delivery_email: null,
        bot_type: null,
        bot_owner_id: null,
        timezone: "",
        profile_data: {},
        date_joined: "",
        is_system_bot: false,
        is_imported_stub: false,
        is_deleted: false,
        ...fields,
    };
}
