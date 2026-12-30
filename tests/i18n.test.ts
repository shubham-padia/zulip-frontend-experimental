// @vitest-environment jsdom

import {createMemo, createRoot, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {
    $t,
    $t_parts,
    $t_short,
    browser_language,
    intl,
    is_rtl_language,
    language_tag,
    set_language,
} from "../src/i18n.ts";

afterEach(async () => {
    await set_language("en");
});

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

it("takes a short name where the longer one is not translated", async () => {
    const to_do = (): string =>
        $t_short({defaultMessage: "To-do"}, {defaultMessage: "Add to-do list"});
    expect(to_do()).toBe("To-do");
    await set_language("en-GB");
    expect(to_do()).toBe("To-do");
    await set_language("de");
    expect(to_do()).toBe("To-do-Liste hinzufügen");
    await set_language("ar");
    expect(to_do()).toBe("To-do");
});

describe("set_language", () => {
    it("loads Zulip's translations for the language", async () => {
        await set_language("de");
        expect($t({defaultMessage: "Log out"})).toBe("Abmelden");
        expect(
            $t(
                {
                    defaultMessage:
                        "{N, plural, one {Delete this option?} other {Delete these options?}}",
                },
                {N: 2},
            ),
        ).toBe("Diese Optionen löschen?");
        // A message Zulip does not have stays English.
        expect($t({defaultMessage: "Hello, {name}."}, {name: "Iago"})).toBe("Hello, Iago.");
        expect(intl.locale).toBe("de");
        expect(document.documentElement.lang).toBe("de");
        expect(document.documentElement.dir).toBe("ltr");

        await set_language("en");
        expect($t({defaultMessage: "Log out"})).toBe("Log out");
        expect(intl.locale).toBe("en");
    });

    it("writes right-to-left languages right to left", async () => {
        await set_language("ar");
        expect($t({defaultMessage: "Log out"})).toBe("تسجيل الخروج");
        expect(document.documentElement.lang).toBe("ar");
        expect(document.documentElement.dir).toBe("rtl");
        await set_language("en");
        expect(document.documentElement.dir).toBe("ltr");
    });

    it("names regional languages with BCP 47 tags", async () => {
        await set_language("zh-hans");
        expect(intl.locale).toBe("zh-Hans");
        expect(document.documentElement.lang).toBe("zh-Hans");
        expect($t({defaultMessage: "Log out"})).not.toBe("Log out");
    });

    it("shows English for a language without translations", async () => {
        await set_language("he");
        expect($t({defaultMessage: "Log out"})).toBe("Log out");
        expect(document.documentElement.dir).toBe("rtl");
    });

    it("keeps the newest language when an older one loads later", async () => {
        const older = set_language("fr");
        const newer = set_language("de");
        await Promise.all([older, newer]);
        expect($t({defaultMessage: "Log out"})).toBe("Abmelden");

        // Going back to the current language cancels a pending switch.
        const pending = set_language("fr");
        await set_language("de");
        await pending;
        expect($t({defaultMessage: "Log out"})).toBe("Abmelden");
    });

    it("updates translations that the UI tracks", async () => {
        const {label, dispose} = createRoot((dispose) => ({
            label: createMemo(() => $t({defaultMessage: "Log out"})),
            dispose,
        }));
        flush();
        expect(label()).toBe("Log out");
        await set_language("de");
        flush();
        expect(label()).toBe("Abmelden");
        dispose();
    });
});

it("finds the language that fits the browser's preferences", () => {
    expect(browser_language(["de-DE", "en"])).toBe("de");
    expect(browser_language(["zh-Hans", "en"])).toBe("zh-hans");
    expect(browser_language(["pt-PT"])).toBe("pt-pt");
    expect(browser_language(["en-GB", "de"])).toBe("en-gb");
    expect(browser_language(["en-US", "de"])).toBe("en");
    expect(browser_language(["xx", "fr-CA"])).toBe("fr");
    expect(browser_language(["xx"])).toBe("en");
    expect(browser_language([])).toBe("en");
});

it("converts language codes", () => {
    expect(language_tag("en")).toBe("en");
    expect(language_tag("en-gb")).toBe("en-GB");
    expect(language_tag("zh-hans")).toBe("zh-Hans");
    expect(is_rtl_language("fa")).toBe(true);
    expect(is_rtl_language("ar-DZ")).toBe(true);
    expect(is_rtl_language("de")).toBe(false);
});
