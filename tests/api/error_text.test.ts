import {expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {error_text} from "../../src/api/error_text.ts";

function api_error(msg: string, http_status = 400, code = "BAD_REQUEST"): ApiError {
    return new ApiError({msg, code, http_status});
}

it("shows the server's message, or a fallback", () => {
    expect(error_text(api_error("Invalid channel name"), "Fallback")).toBe("Invalid channel name");
    expect(error_text(api_error(""), "Fallback")).toBe("Fallback");
    expect(error_text(new TypeError("Failed to fetch"), "Fallback")).toBe("Fallback");
    expect(error_text(new TypeError("Failed to fetch"))).toBe("Could not reach the Zulip server.");
});

it("leaves out the technical text of a server that fails", () => {
    const failed = api_error("Internal server error", 500);
    expect(error_text(failed, "Fallback")).toBe("Fallback");
    expect(error_text(failed)).toBe("An unknown error occurred.");
    // An error page that is not JSON, such as a proxy's.
    const page = api_error("Request Entity Too Large", 413, "BAD_RESPONSE");
    expect(error_text(page, "Fallback")).toBe("Fallback");
});
