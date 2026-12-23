// People by their name. As the web app, the names are kept in an index,
// so that a message being written does not go through everyone in the
// organization for each name in it.

import {create_kept, plain_users} from "./plain_state.ts";
import type {AppState, User} from "./types.ts";

const user_ids_by_name = create_kept((state: Pick<AppState, "users">) => {
    const by_name = new Map<string, number[]>();
    const users = Object.values(plain_users(state));
    for (const {full_name, user_id} of users) {
        const key = full_name.toLowerCase();
        const user_ids = by_name.get(key);
        if (user_ids === undefined) {
            by_name.set(key, [user_id]);
        } else {
            user_ids.push(user_id);
        }
    }
    return by_name;
});

// The users with a name, in any case, as Zulip's
// people.people_by_name_dict.
export function find_users_by_name(state: Pick<AppState, "users">, name: string): User[] {
    return (user_ids_by_name(state).get(name.toLowerCase()) ?? []).flatMap(
        (user_id) => state.users[user_id] ?? [],
    );
}
