import {expect, it} from "vitest";

import {$t} from "../src/i18n.ts";

it("formats ICU plurals and values from the default message", () => {
    expect(
        $t({defaultMessage: "{count, plural, one {# message} other {# messages}}"}, {count: 1}),
    ).toBe("1 message");
    expect(
        $t({defaultMessage: "{count, plural, one {# message} other {# messages}}"}, {count: 3}),
    ).toBe("3 messages");
    expect($t({defaultMessage: "Hello, {name}."}, {name: "Iago"})).toBe("Hello, Iago.");
});
