import {expect, it} from "vitest";

import type {EmojiNameStatus} from "../../../src/settings/sections/emoji_names.ts";
import {
    emoji_name_of_file,
    emoji_name_statuses,
    is_usable,
} from "../../../src/settings/sections/emoji_names.ts";
import {make_realm_emoji} from "../../fixtures/emoji_data.ts";

it("names an emoji after its file", () => {
    expect(emoji_name_of_file("octo_help.png")).toBe("octo_help");
    expect(emoji_name_of_file("Slow Snail (2).GIF")).toBe("slow_snail_2");
    expect(emoji_name_of_file("Café.au-lait.webp")).toBe("cafe_au-lait");
    expect(emoji_name_of_file("-parrot-")).toBe("parrot");
    expect(emoji_name_of_file("絵文字.png")).toBe("");
});

it("tells which names the server will take", () => {
    const parrot = make_realm_emoji({id: "1", name: "party_parrot"});
    const names = {
        octo_help: "free",
        " octo help ": "repeated",
        " ": "missing",
        Octo: "invalid_characters",
        "octo-": "invalid_end",
        "party parrot": "taken",
        old: "free",
        cake: "overrides_default",
        "cake ": "repeated",
    } satisfies Record<string, EmojiNameStatus["kind"]>;
    const statuses = (can_override: boolean): EmojiNameStatus[] =>
        emoji_name_statuses(Object.keys(names), {
            custom_emoji: [parrot, make_realm_emoji({id: "2", name: "old", deactivated: true})],
            is_default_emoji: (name) => name === "cake",
            can_override,
        });
    expect(statuses(true).map(({kind}) => kind)).toEqual(Object.values(names));
    expect(statuses(true)[5]).toEqual({kind: "taken", by: parrot});
    expect(statuses(true).filter(is_usable)).toHaveLength(3);
    expect(statuses(false).slice(-2)).toEqual([{kind: "default_emoji"}, {kind: "default_emoji"}]);
});
