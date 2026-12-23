import {createStore, flush, untrack} from "solid-js";
import {expect, it} from "vitest";

import {plain_users} from "../../src/state/plain_state.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";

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
