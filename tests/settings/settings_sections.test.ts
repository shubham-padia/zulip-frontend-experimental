import {describe, expect, it} from "vitest";

import {parse_settings_hash, settings_hash} from "../../src/settings/settings_sections.ts";

describe("parse_settings_hash", () => {
    it("reads the web app's settings hashes", () => {
        const route = parse_settings_hash("#settings/preferences")!;
        expect(route.tab).toBe("settings");
        expect(route.section.key).toBe("preferences");
        expect(route.section_given).toBe(true);
        expect(settings_hash(route.section)).toBe("#settings/preferences");

        const organization = parse_settings_hash("#organization/users")!;
        expect(organization.tab).toBe("organization");
        expect(organization.section.key).toBe("users");
    });

    it("opens a tab's first section for a bare or unknown hash", () => {
        expect(parse_settings_hash("#settings")).toMatchObject({
            tab: "settings",
            section: {key: "profile"},
            section_given: false,
        });
        expect(parse_settings_hash("#organization/nonsense")).toMatchObject({
            tab: "organization",
            section: {key: "organization-profile"},
            section_given: false,
        });
        // A personal section key is not an organization section.
        expect(parse_settings_hash("#organization/profile")?.section.key).toBe(
            "organization-profile",
        );
    });

    it("ignores other hashes", () => {
        expect(parse_settings_hash("#feed")).toBeUndefined();
        expect(parse_settings_hash("#narrow/channel/9-devel")).toBeUndefined();
        expect(parse_settings_hash("")).toBeUndefined();
        expect(parse_settings_hash("#settingsx")).toBeUndefined();
    });
});
