import {describe, expect, it} from "vitest";

import {group_reactions, reaction_title} from "../../src/message_feed/reaction_groups.ts";
import type {ReactionGroup} from "../../src/message_feed/reaction_groups.ts";
import type {Reaction} from "../../src/state/types.ts";

const thumbs_up = {emoji_name: "+1", emoji_code: "1f44d", reaction_type: "unicode_emoji"} as const;
const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"} as const;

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
});

describe("reaction_title", () => {
    const names = new Map([
        [8, "King Hamlet"],
        [12, "Othello"],
        [13, "Cordelia"],
    ]);
    function title(user_ids: number[]): string {
        const group: ReactionGroup = {...thumbs_up, key: "", user_ids};
        return reaction_title(group, 11, (user_id) => names.get(user_id));
    }

    it("names who reacted", () => {
        expect(title([11])).toBe("You (click to remove) reacted with :+1:");
        expect(title([8])).toBe("King Hamlet reacted with :+1:");
        expect(title([8, 11])).toBe("You (click to remove) and King Hamlet reacted with :+1:");
        expect(title([8, 12])).toBe("King Hamlet and Othello reacted with :+1:");
        expect(title([8, 11, 12, 13])).toBe(
            "You (click to remove), King Hamlet, Othello and Cordelia reacted with :+1:",
        );
        expect(title([8, 99])).toBe("King Hamlet and Unknown user reacted with :+1:");
    });
});
