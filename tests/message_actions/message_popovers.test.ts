import {afterEach, describe, expect, it, vi} from "vitest";

import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {find_emoji} from "../../src/message_actions/message_popovers.tsx";
import {server_emoji_data} from "../fixtures/emoji_data.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("find_emoji", () => {
    it("finds an emoji by its name or an alias", () => {
        const data = build_emoji_data(server_emoji_data, {});
        expect(find_emoji(data, "tada")?.emoji_code).toBe("1f389");
        expect(find_emoji(data, "thumbs_up")?.name).toBe("+1");
        expect(find_emoji(data, "nope")).toBeUndefined();
        expect(find_emoji(undefined, "tada")).toBeUndefined();
    });
});
