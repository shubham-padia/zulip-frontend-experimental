import {afterEach, describe, expect, it} from "vitest";

import {$t, $t_parts, browser_language, intl, set_language} from "../src/i18n.ts";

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

describe("languages", () => {
    afterEach(async () => {
        await set_language("en");
    });

    it("picks the browser's first language that Zulip is translated to", () => {
        expect(browser_language(["xx-YY", "de-DE", "fr"])).toBe("de");
        expect(browser_language(["fr-CA"])).toBe("fr");
        expect(browser_language(["en-GB", "de"])).toBe("en-gb");
        expect(browser_language(["zh-TW"])).toBe("zh-tw");
        expect(browser_language(["en-US", "de"])).toBe("en");
        expect(browser_language(["xx"])).toBe("en");
        expect(browser_language([])).toBe("en");
    });

    it("shows the messages of the language once its catalog loads", async () => {
        expect($t({defaultMessage: "Log out"})).toBe("Log out");
        await set_language("de");
        expect($t({defaultMessage: "Log out"})).toBe("Abmelden");
        expect(
            $t(
                {
                    defaultMessage:
                        "Done! {N, plural, one {# message} other {# messages}} marked as read.",
                },
                {N: 2},
            ),
        ).toBe("Fertig! 2 Nachrichten als gelesen markiert.");
        expect(intl.locale).toBe("de");
        expect(document.documentElement.lang).toBe("de");

        await set_language("zh-hans");
        expect($t({defaultMessage: "Log out"})).toBe("退出");

        await set_language("en");
        expect($t({defaultMessage: "Log out"})).toBe("Log out");
        expect(document.documentElement.lang).toBe("en");
    });

    it("falls back to the English message where there is no translation", async () => {
        await set_language("de");
        expect($t({defaultMessage: "A message only this client has"})).toBe(
            "A message only this client has",
        );
        await set_language("xx");
        expect(intl.locale).toBe("xx");
        expect($t({defaultMessage: "Log out"})).toBe("Log out");
    });

    it("shows the language asked for last", async () => {
        const german = set_language("de");
        const french = set_language("fr");
        await Promise.all([german, french]);
        expect($t({defaultMessage: "Log out"})).toBe("Se déconnecter");
        expect(intl.locale).toBe("fr");
    });
});
