import {describe, expect, it} from "vitest";

import {
    create_translator_finder,
    equivalence_key,
    first_translation,
    translation_adapter,
} from "../../tools/equivalent_message.ts";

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

describe("create_translator_finder", () => {
    function translate(message: string, catalog: Record<string, string>): string | undefined {
        return first_translation(create_translator_finder(Object.keys(catalog))(message), catalog);
    }

    it("prefers the message itself, and skips one that is not translated", () => {
        expect(translate("Views", {VIEWS: "ビュー", Views: "表示"})).toBe("表示");
        expect(translate("Views", {VIEWS: "ビュー", Views: ""})).toBe("ビュー");
    });

    it("starts with a capital where the client does", () => {
        expect(translate("More views", {"more views": "weitere Ansichten"})).toBe(
            "Weitere Ansichten",
        );
    });

    it("puts the client's placeholders where Zulip fills in a tag", () => {
        const catalog = {
            "Archive <z-link></z-link>?": "<z-link> </z-link> archivieren?",
            "By <z-user></z-user> on <z-date></z-date>.": "Am <z-date></z-date>.",
        };
        expect(translate("Archive #{channel_name}?", catalog)).toBe("#{channel_name} archivieren?");
        // Words in place of a tag make another message.
        expect(translate("Archive this channel?", catalog)).toBeUndefined();
        // The translation has lost the user.
        expect(translate("By {name} on {date}.", catalog)).toBeUndefined();
    });

    it("leaves out what the client shows after the text, and its markup", () => {
        const catalog = {
            "Unable to log in: <z-pills></z-pills>": "Kein Zugang: <z-pills></z-pills>",
            "Edit <z-link></z-link> (<i>archived</i>)":
                "<z-link></z-link> ändern (<i>archiviert</i>)",
        };
        expect(translate("Unable to log in:", catalog)).toBe("Kein Zugang:");
        expect(translate("Edit #{name} (archived)", catalog)).toBe("#{name} ändern (archiviert)");
        expect(translate("{count} muted", {"{count} MUTED": "{count} 静音"})).toBe("{count} 静音");
    });

    it("adds values and shortcuts to a label", () => {
        const catalog = {Role: "Rolle", "Added:": "Hinzugefügt:", guest: "Gast"};
        expect(translate("Role:", catalog)).toBe("Rolle:");
        expect(translate("Role ({count})", catalog)).toBe("Rolle ({count})");
        expect(translate("Role (r)", catalog)).toBe("Rolle (r)");
        expect(translate("Added: {names}.", catalog)).toBe("Hinzugefügt: {names}.");
        expect(translate("(guest)", catalog)).toBe("(Gast)");
        expect(translate("Role {name}", catalog)).toBeUndefined();
        expect(translate("Failed: {error}", {"Failed.": "失敗しました。"})).toBe(
            "失敗しました: {error}",
        );
    });

    it("puts sentences together only when all are translated", () => {
        const catalog = {"Leave?": "Verlassen?", "You can't rejoin.": "Endgültig."};
        expect(translate("Leave? You can't rejoin.", catalog)).toBe("Verlassen? Endgültig.");
        expect(translate("Leave? You can't rejoin.", {...catalog, "Leave?": ""})).toBeUndefined();
        expect(translate("Leave? Are you sure?", catalog)).toBeUndefined();
        expect(
            translate("Added: {count, plural, one {# user.} other {# users.}}", {
                "Added:": "Neu:",
                "{n, plural, one {# user.} other {# users.}}": "{n} Nutzer.",
            }),
        ).toBe("Neu: {count} Nutzer.");
    });
});
