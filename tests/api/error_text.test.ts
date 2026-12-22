import {expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {error_text} from "../../src/api/error_text.ts";

function api_error(msg: string): ApiError {
    return new ApiError({msg, code: "BAD_REQUEST", http_status: 400});
}

it("shows the server's message, or a fallback", () => {
    expect(error_text(api_error("Invalid channel name"), "Fallback")).toBe("Invalid channel name");
    expect(error_text(api_error(""), "Fallback")).toBe("Fallback");
    expect(error_text(new TypeError("Failed to fetch"), "Fallback")).toBe("Fallback");
    expect(error_text(new TypeError("Failed to fetch"))).toBe("Could not reach the Zulip server.");
});
