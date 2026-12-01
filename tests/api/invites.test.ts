import {describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {invitation_failure} from "../../src/api/invites.ts";

describe("invitation_failure", () => {
    it("reads which emails were not invited", () => {
        const body = {
            result: "error",
            msg: "Some of those addresses are already using Zulip, so we didn't send them an invitation. We did send invitations to everyone else!",
            code: "INVITATION_FAILED",
            errors: [["hamlet@zulip.com", "Already has an account.", false]],
            sent_invitations: true,
            license_limit_reached: false,
            daily_limit_reached: false,
        };
        const error = new ApiError({
            msg: body.msg,
            code: body.code,
            http_status: 400,
            body,
        });
        expect(invitation_failure(error)).toEqual({
            msg: body.msg,
            code: "INVITATION_FAILED",
            errors: [["hamlet@zulip.com", "Already has an account.", false]],
            sent_invitations: true,
            license_limit_reached: false,
            daily_limit_reached: false,
        });
    });

    it("is undefined for other errors", () => {
        expect(invitation_failure(new Error("offline"))).toBeUndefined();
        expect(
            invitation_failure(
                new ApiError({msg: "Bad", code: "BAD_REQUEST", http_status: 400, body: {}}),
            ),
        ).toBeUndefined();
    });
});
