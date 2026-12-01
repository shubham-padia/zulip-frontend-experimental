import {describe, expect, it} from "vitest";

import {
    parse_user_profile_hash,
    user_profile_hash,
} from "../../src/user_profile/user_profile_route.ts";

describe("parse_user_profile_hash", () => {
    it("reads the user id of #user hashes", () => {
        expect(parse_user_profile_hash("#user/8")).toEqual({user_id: 8});
        expect(parse_user_profile_hash(user_profile_hash(12))).toEqual({user_id: 12});
        expect(parse_user_profile_hash("#user/8/extra")).toEqual({user_id: 8});
    });

    it("names no user for a section that is not an id", () => {
        expect(parse_user_profile_hash("#user")?.user_id).toBeNaN();
        expect(parse_user_profile_hash("#user/hamlet")?.user_id).toBeNaN();
    });

    it("ignores other hashes", () => {
        expect(parse_user_profile_hash("#users/8")).toBeUndefined();
        expect(parse_user_profile_hash("#narrow/dm/8-Hamlet")).toBeUndefined();
        expect(parse_user_profile_hash("")).toBeUndefined();
    });
});
