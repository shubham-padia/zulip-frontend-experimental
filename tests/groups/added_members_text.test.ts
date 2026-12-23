import {describe, expect, it} from "vitest";

import type {AddedMembers} from "../../src/groups/added_members_text.ts";
import {added_members_text} from "../../src/groups/added_members_text.ts";

function text(members: Partial<AddedMembers>): string[] {
    return added_members_text({
        users: [],
        groups: [],
        already_members: [],
        ignored_deactivated: [],
        ...members,
    });
}

const names = (count: number): string[] =>
    Array.from({length: count}, (_, index) => `Member ${index + 1}`);

describe("added_members_text", () => {
    it("names a few members", () => {
        expect(text({users: ["Hamlet", "Iago"], groups: ["Designers"]})).toEqual([
            "Added: Hamlet, Iago, and Designers.",
        ]);
        expect(
            text({users: ["Hamlet"], already_members: ["Iago"], ignored_deactivated: ["Cordelia"]}),
        ).toEqual([
            "Added: Hamlet.",
            "Already a member: Iago.",
            "Ignored deactivated users: Cordelia.",
        ]);
    });

    it("counts more than five", () => {
        expect(text({users: names(6)})).toEqual(["Added: 6 users."]);
        expect(text({groups: names(6)})).toEqual(["Added: 6 groups."]);
        expect(text({users: names(5), groups: names(2)})).toEqual(["Added: 5 users and 2 groups."]);
        expect(
            text({users: names(1), already_members: names(4), ignored_deactivated: names(1)}),
        ).toEqual(["Added: 1 user.", "Already a member: 4 users.", "Ignored deactivated: 1 user."]);
    });

    it("says when there was no one to add", () => {
        expect(text({already_members: names(9)})).toEqual(["All users were already members."]);
    });
});
