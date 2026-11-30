import {expect, it} from "vitest";

import {narrow_key} from "../../src/state/narrow_key.ts";

it("keys each narrow, ignoring topic case", () => {
    expect(narrow_key({kind: "combined_feed"})).toBe("combined_feed");
    expect(narrow_key({kind: "channel", channel_id: 9})).toBe("channel:9");
    expect(narrow_key({kind: "topic", channel_id: 9, topic: "Lunch"})).toBe("topic:9:lunch");
    expect(narrow_key({kind: "dm", user_ids: [8, 12]})).toBe("dm:8,12");
});
