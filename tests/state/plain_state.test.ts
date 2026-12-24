import {createStore, flush, untrack} from "solid-js";
import {expect, it} from "vitest";

import {plain_users, with_plain_users} from "../../src/state/plain_state.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

it("follows the users, and keeps those that did not change", () => {
    const [state, set_state] = createStore(
        make_app_state({
            users: {
                8: make_user({user_id: 8, full_name: "King Hamlet"}),
                12: make_user({user_id: 12, full_name: "Othello"}),
            },
        }),
    );
    const read = (): ReturnType<typeof plain_users> => untrack(() => plain_users(state));
    const before = read();
    expect(before[8]!.full_name).toBe("King Hamlet");

    set_state((draft) => {
        draft.users[8]!.full_name = "Hamlet";
        draft.users[13] = make_user({user_id: 13, full_name: "Aaron"});
    });
    flush();
    const after = read();
    expect(Object.values(after).map((user) => user.full_name)).toEqual([
        "Hamlet",
        "Othello",
        "Aaron",
    ]);
    expect(after[12]).toBe(before[12]);
    expect(read()).toBe(after);
});

it("follows people who join an organization that is not small", () => {
    const user_ids = Array.from({length: 40}, (_unused, index) => index + 1);
    const [state, set_state] = createStore(
        make_app_state({
            users: Object.fromEntries(
                user_ids.map((user_id) => [user_id, make_user({user_id, full_name: "Someone"})]),
            ),
        }),
    );
    const read = (): ReturnType<typeof plain_users> => untrack(() => plain_users(state));
    expect(Object.keys(read())).toHaveLength(40);
    for (const user_id of [41, 42]) {
        set_state((draft) => {
            draft.users[user_id] = make_user({user_id, full_name: "Aaron"});
        });
        flush();
        expect(Object.keys(read())).toHaveLength(user_id);
        expect(read()[user_id]!.full_name).toBe("Aaron");
    }
});

it("follows the rest of the state too", () => {
    const [state, set_state] = createStore(make_app_state());
    const combined = with_plain_users(state);
    expect(with_plain_users(state)).toBe(combined);
    set_state((draft) => {
        draft.muted_users[8] = 1_764_000_000;
        draft.users[13] = make_user({user_id: 13, full_name: "Aaron"});
    });
    flush();
    expect(untrack(() => combined.muted_users[8])).toBe(1_764_000_000);
    expect(untrack(() => combined.users[13]?.full_name)).toBe("Aaron");
});
