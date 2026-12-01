import {expect, it} from "vitest";

import {$t, $t_parts} from "../src/i18n.ts";

it("formats ICU plurals and values from the default message", () => {
    expect(
        $t({defaultMessage: "{count, plural, one {# message} other {# messages}}"}, {count: 1}),
    ).toBe("1 message");
    expect(
        $t({defaultMessage: "{count, plural, one {# message} other {# messages}}"}, {count: 3}),
    ).toBe("3 messages");
    expect($t({defaultMessage: "Hello, {name}."}, {name: "Iago"})).toBe("Hello, Iago.");
});

it("formats tags as the caller's parts", () => {
    expect(
        $t_parts<{tag: string; parts: unknown[]}>(
            {defaultMessage: "Click <icon></icon> or <z-link>here</z-link>, {name}."},
            {
                icon: (parts) => ({tag: "icon", parts}),
                "z-link": (parts) => ({tag: "link", parts}),
                name: "Iago",
            },
        ),
    ).toEqual([
        "Click ",
        {tag: "icon", parts: []},
        " or ",
        {tag: "link", parts: ["here"]},
        ", Iago.",
    ]);
    expect($t_parts({defaultMessage: "Plain"}, {})).toEqual(["Plain"]);
});
