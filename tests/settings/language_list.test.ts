import {describe, expect, it} from "vitest";

import {language_display_name, language_options} from "../../src/settings/language_list.ts";

describe("language_display_name", () => {
    it("names a language in itself", () => {
        expect(language_display_name("de")).toBe("Deutsch");
        expect(language_display_name("en")).toBe("English (United States)");
        expect(language_display_name("pt")).toBe("Português (Brasil)");
    });

    it("uses the web app's names where browsers give English ones", () => {
        expect(language_display_name("bqi")).toBe("Bakhtiari");
        expect(language_display_name("cy")).toBe("Cymraeg");
        expect(language_display_name("mn")).toBe("Монгол");
        expect(language_display_name("si")).toBe("සිංහල");
    });
});

describe("language_options", () => {
    it("lists languages by name, with how much is translated", () => {
        const options = language_options();
        expect(options).toContainEqual({value: "de", label: "Deutsch (99%)"});
        expect(options).toContainEqual({value: "en", label: "English (United States)"});
        const labels = options.map((option) => option.label);
        expect(labels).toEqual(labels.toSorted((a, b) => a.localeCompare(b)));
    });
});
