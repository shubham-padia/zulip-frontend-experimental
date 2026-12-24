import {expect, it} from "vitest";

import {ConversationPictures} from "../src/conversation_pictures.tsx";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_user} from "./fixtures/example_user.ts";
import {render_with_app} from "./fixtures/render_with_app.tsx";

const me = 1;

// How many people have a picture, and how many more there are.
function pictures(user_ids: number[]): {shown: number; more: string | null} {
    const state = make_app_state({current_user_id: me});
    for (const user_id of user_ids) {
        state.users[user_id] = make_user({user_id, full_name: `Person ${user_id}`});
    }
    const {container, dispose} = render_with_app(
        () => <ConversationPictures class="" user_ids={user_ids} />,
        {state},
    );
    const more = container.querySelector(".conversation-pictures-more");
    const all = container.querySelectorAll(".conversation-picture").length;
    dispose();
    return {
        shown: more === null ? all : all - 1,
        more: more?.getAttribute("data-count") ?? null,
    };
}

it("shows up to four people, and says how many more there are", () => {
    expect(pictures([me])).toEqual({shown: 1, more: null});
    expect(pictures([me, 2])).toEqual({shown: 1, more: null});
    expect(pictures([me, 2, 3])).toEqual({shown: 2, more: null});
    expect(pictures([2, 3, 4, 5])).toEqual({shown: 4, more: null});
    expect(pictures([me, 2, 3, 4, 5, 6])).toEqual({shown: 3, more: "2"});
});
