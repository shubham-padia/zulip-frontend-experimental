import {createStore, flush, untrack} from "solid-js";
import {expect, it} from "vitest";

import {find_users_by_name} from "../../src/state/find_by_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

it("finds users by name, in any case", () => {
    const [state, set_state] = createStore(
        make_app_state({
            users: {
                8: make_user({user_id: 8, full_name: "King Hamlet"}),
                12: make_user({user_id: 12, full_name: "Othello"}),
            },
        }),
    );
    const ids_named = (name: string): number[] =>
        untrack(() => find_users_by_name(state, name).map((user) => user.user_id));
    expect(ids_named("king hamlet")).toEqual([8]);
    expect(ids_named("Hamlet")).toEqual([]);

    set_state((draft) => {
        draft.users[12]!.full_name = "King hamlet";
    });
    flush();
    expect(ids_named("King Hamlet")).toEqual([8, 12]);
    expect(ids_named("Othello")).toEqual([]);
});
