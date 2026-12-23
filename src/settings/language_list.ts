// The languages Zulip's interface is translated to, from zulip/zulip's
// locale/language_name_map.json (Apache-2.0). The server sends this
// list only in the web app's page, not through the API, so it is
// copied here. As in the web app, languages less than 5% translated
// are left out.

import {strcmp} from "../util.ts";

export type Language = {
    code: string;
    locale: string;
    // Undefined for English, the source language.
    percent_translated: number | undefined;
};

export const language_list: Language[] = [
    {code: "id", locale: "id", percent_translated: 10},
    {code: "en-gb", locale: "en_GB", percent_translated: 80},
    {code: "ca", locale: "ca", percent_translated: 99},
    {code: "cs", locale: "cs", percent_translated: 73},
    {code: "zh-tw", locale: "zh_TW", percent_translated: 99},
    {code: "cy", locale: "cy", percent_translated: 35},
    {code: "da", locale: "da", percent_translated: 26},
    {code: "de", locale: "de", percent_translated: 99},
    {code: "et", locale: "et", percent_translated: 17},
    {code: "en", locale: "en", percent_translated: undefined},
    {code: "es", locale: "es", percent_translated: 99},
    {code: "fr", locale: "fr", percent_translated: 99},
    {code: "gu", locale: "gu", percent_translated: 57},
    {code: "hr", locale: "hr", percent_translated: 99},
    {code: "it", locale: "it", percent_translated: 99},
    {code: "hu", locale: "hu", percent_translated: 34},
    {code: "mn", locale: "mn", percent_translated: 47},
    {code: "nl", locale: "nl", percent_translated: 54},
    {code: "pl", locale: "pl", percent_translated: 89},
    {code: "pt", locale: "pt", percent_translated: 80},
    {code: "pt-pt", locale: "pt_PT", percent_translated: 80},
    {code: "ro", locale: "ro", percent_translated: 44},
    {code: "si", locale: "si", percent_translated: 19},
    {code: "sl", locale: "sl", percent_translated: 88},
    {code: "fi", locale: "fi", percent_translated: 99},
    {code: "sv", locale: "sv", percent_translated: 97},
    {code: "tl", locale: "tl", percent_translated: 5},
    {code: "vi", locale: "vi", percent_translated: 29},
    {code: "tr", locale: "tr", percent_translated: 60},
    {code: "el", locale: "el", percent_translated: 8},
    {code: "be", locale: "be", percent_translated: 97},
    {code: "bg", locale: "bg", percent_translated: 47},
    {code: "ru", locale: "ru", percent_translated: 99},
    {code: "sr", locale: "sr", percent_translated: 52},
    {code: "uk", locale: "uk", percent_translated: 94},
    {code: "ar", locale: "ar", percent_translated: 61},
    {code: "fa", locale: "fa", percent_translated: 99},
    {code: "hi", locale: "hi", percent_translated: 8},
    {code: "ta", locale: "ta", percent_translated: 79},
    {code: "ko", locale: "ko", percent_translated: 26},
    {code: "ja", locale: "ja", percent_translated: 75},
    {code: "zh-hans", locale: "zh_Hans", percent_translated: 85},
];

// A language's name in itself, as the web app's i18n.ts shows it.
export function language_display_name(code: string): string {
    switch (code) {
        // Chromium's Intl.DisplayNames returns English names for a
        // few languages, so the web app hard-codes these ones.
        case "bqi":
            return "Bakhtiari";
        case "cy":
            return "Cymraeg";
        case "mn":
            return "Монгол";
        case "si":
            return "සිංහල";
    }
    // Zulip's convention for these bare codes.
    const locale = code === "en" ? "en-US" : code === "pt" ? "pt-BR" : code;
    const name =
        new Intl.DisplayNames([locale], {type: "language", languageDisplay: "standard"}).of(
            locale,
        ) ?? code;
    return name.replace(/^./u, (first) => first.toLocaleUpperCase(locale));
}

// The options of a language picker, sorted by name, as the web app's
// settings_components.language_options.
export function language_options(): {value: string; label: string}[] {
    return language_list
        .map((language) => {
            const name = language_display_name(language.code);
            return {
                value: language.code,
                label:
                    language.percent_translated === undefined
                        ? name
                        : `${name} (${language.percent_translated}%)`,
            };
        })
        .toSorted((a, b) => strcmp(a.label, b.label));
}
