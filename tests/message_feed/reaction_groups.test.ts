import {describe, expect, it} from "vitest";

import {
    group_reactions,
    reaction_title,
    reaction_vote_list,
    reactors_parts,
    should_display_reactors,
} from "../../src/message_feed/reaction_groups.ts";
import type {ReactionGroup} from "../../src/message_feed/reaction_groups.ts";
import type {AppState, Reaction} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

const thumbs_up = {emoji_name: "+1", emoji_code: "1f44d", reaction_type: "unicode_emoji"} as const;
const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"} as const;

function make_state(): AppState {
    const state = make_app_state();
    state.users[12] = make_user({user_id: 12, full_name: "Othello"});
    state.users[13] = make_user({user_id: 13, full_name: "Cordelia"});
    return state;
}

function group(user_ids: number[]): ReactionGroup {
    return {...thumbs_up, key: "", user_ids};
}

describe("group_reactions", () => {
    it("groups reactions by emoji, in order of first use", () => {
        const reactions: Reaction[] = [
            {...tada, user_id: 8},
            {...thumbs_up, user_id: 11},
            {...tada, emoji_name: "party", user_id: 12},
        ];
        expect(group_reactions(reactions)).toEqual([
            {...tada, key: "unicode_emoji,1f389", user_ids: [8, 12]},
            {...thumbs_up, key: "unicode_emoji,1f44d", user_ids: [11]},
        ]);
    });

    it("counts a repeated reaction once", () => {
        const reactions: Reaction[] = [
            {...tada, user_id: 8},
            {...tada, user_id: 8},
        ];
        expect(group_reactions(reactions)[0]?.user_ids).toEqual([8]);
    });
});

describe("reaction_title", () => {
    it("names who reacted", () => {
        const state = make_state();
        const title = (user_ids: number[]): string => reaction_title(group(user_ids), state);
        expect(title([11])).toBe("You (click to remove) reacted with :+1:");
        expect(title([8])).toBe("King Hamlet reacted with :+1:");
        expect(title([8, 11])).toBe("You (click to remove) and King Hamlet reacted with :+1:");
        expect(title([8, 12])).toBe("King Hamlet and Othello reacted with :+1:");
        expect(title([8, 11, 12, 13])).toBe(
            "You (click to remove), King Hamlet, Othello and Cordelia reacted with :+1:",
        );
        expect(title([8, 99])).toBe("King Hamlet and Unknown user reacted with :+1:");
    });

    it("hides muted users and marks guests", () => {
        const state = make_state();
        state.users[12]!.is_guest = true;
        state.users[13]!.is_guest = true;
        state.muted_users[13] = 1_764_000_000;
        state.muted_users[8] = 1_764_000_000;
        expect(reaction_title(group([8, 12, 13]), state)).toBe(
            "Muted user, Othello (guest) and Muted user (guest) reacted with :+1:",
        );
        state.realm.realm_enable_guest_user_indicator = false;
        expect(reaction_title(group([12]), state)).toBe("Othello reacted with :+1:");
    });
});

describe("reaction_vote_list", () => {
    it("names who reacted on a message with up to three reactions", () => {
        const state = make_state();
        const groups = [group([11, 8]), {...group([12]), key: "other"}];
        expect(should_display_reactors(groups, state)).toBe(true);
        expect(reaction_vote_list(groups[0]!, true, state)).toEqual(["You", "King Hamlet"]);
        expect(reaction_vote_list(groups[1]!, true, state)).toEqual(["Othello"]);
    });

    it("counts them on busier messages, or when the user asks", () => {
        const state = make_state();
        const groups = [group([11, 8]), {...group([12, 13]), key: "other"}];
        expect(should_display_reactors(groups, state)).toBe(false);
        expect(reaction_vote_list(groups[0]!, false, state)).toEqual(["2"]);
        state.user_settings.display_emoji_reaction_users = false;
        expect(should_display_reactors([group([8])], state)).toBe(false);
    });
});

describe("reactors_parts", () => {
    function said(user_ids: number[]): string {
        const reactions = user_ids.map((user_id) => ({...thumbs_up, user_id}));
        return reactors_parts(reactions, make_state())
            .map(({text, is_name}) => (is_name ? `*${text}*` : text))
            .join("");
    }

    it("names up to three people, once each", () => {
        expect(said([8])).toBe("*King Hamlet* reacted to your message");
        expect(said([8, 12, 8])).toBe("*King Hamlet and Othello* reacted to your message");
        expect(said([8, 12, 13])).toBe(
            "*King Hamlet, Othello, and Cordelia* reacted to your message",
        );
    });

    it("counts the rest of more people", () => {
        expect(said([8, 12, 13, 14])).toBe(
            "*King Hamlet, Othello* and 2 others reacted to your message",
        );
    });

    it("leaves out the user, unless nobody else reacted", () => {
        expect(said([11, 8])).toBe("*King Hamlet* reacted to your message");
        expect(said([11])).toBe("*You* reacted to your message");
    });
});
