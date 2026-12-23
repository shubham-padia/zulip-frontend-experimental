// Which users or bots a settings table lists. As zulip/zulip's
// web/src/settings_users.ts update_view_on_deactivate and
// update_view_on_reactivate (Apache-2.0), one that is deactivated or
// reactivated while the table shows it stays, so that the change can
// be seen and taken back, until the table is opened again.

import type {Accessor} from "solid-js";
import {createMemo} from "solid-js";

import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";

export function create_kept_listing(options: {
    // The users that belong in the table.
    listed: Accessor<User[]>;
    // Whether the table lists active users, or deactivated ones.
    active: Accessor<boolean>;
    // Names the table. Another one keeps nothing of the one before.
    table: Accessor<string>;
}): Accessor<User[]> {
    const {state} = use_app();
    const seen = createMemo((previous: {table: string; user_ids: Set<number>} | undefined) => {
        const table = options.table();
        const user_ids = new Set(options.listed().map((user) => user.user_id));
        return {
            table,
            user_ids: previous?.table === table ? previous.user_ids.union(user_ids) : user_ids,
        };
    });
    return createMemo(() => {
        const listed = options.listed();
        const listed_ids = new Set(listed.map((user) => user.user_id));
        const kept = [...seen().user_ids.difference(listed_ids)]
            .map((user_id) => state.users[user_id])
            .filter(
                (user): user is User =>
                    user !== undefined && !user.is_deleted && user.is_active !== options.active(),
            );
        return [...listed, ...kept];
    });
}
