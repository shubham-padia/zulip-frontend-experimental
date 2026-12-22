import {describe, expect, it} from "vitest";

import {equivalence_key, translation_adapter} from "../../tools/equivalent_message.ts";

function adapt(client: string, zulip: string, translation: string): string | undefined {
    expect(equivalence_key(client)).toBe(equivalence_key(zulip));
    return translation_adapter(client, zulip)?.(translation);
}

describe("translation_adapter", () => {
    it("renames placeholders and tags, whatever their order in the translation", () => {
        expect(
            adapt(
                "<b>{name}</b> has {count, plural, one {# invitation} other {# invitations}}.",
                "<strong>{username}</strong> has {invites, plural, one {# invitation} other {# invitations}}.",
                "{invites, plural, one {# Einladung} other {# Einladungen}} hat <strong>{username}</strong>.",
            ),
        ).toBe("{count, plural, one {# Einladung} other {# Einladungen}} hat <b>{name}</b>.");
    });

    it("drops the tags the client leaves out, and extra spaces", () => {
        expect(
            adapt(
                "Mute {user_name}? They won't know.",
                "Mute <z-highlight>{user_name}</z-highlight>?  They won't know.",
                "<z-highlight>{user_name}</z-highlight> stummschalten?  Niemand erfährt es.",
            ),
        ).toBe("{user_name} stummschalten? Niemand erfährt es.");
    });

    it("keeps a message whose tag the code fills in", () => {
        expect(translation_adapter("Message", "Message <z-label></z-label>")).toBeUndefined();
    });

    it("uses an upper case message only in scripts without cases", () => {
        expect(adapt("Views", "VIEWS", "ビュー")).toBe("ビュー");
        expect(adapt("Views", "VIEWS", "ANSICHTEN")).toBeUndefined();
    });

    it("tells apart plurals with different words", () => {
        expect(
            translation_adapter(
                "{N, plural, one {hour} other {hours}}",
                "{N, plural, one {minute} other {minutes}}",
            ),
        ).toBeUndefined();
    });
});
