import {describe, expect, it} from "vitest";

import {
    parse_settings_hash,
    section_tab_of_hash,
    settings_hash,
    settings_sections,
} from "../../src/settings/settings_sections.ts";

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

    it("reads the tab of a section with tabs", () => {
        const users = parse_settings_hash("#organization/users/deactivated")!;
        expect(users).toMatchObject({section: {key: "users"}, section_tab: "deactivated"});
        expect(settings_hash(users.section)).toBe("#organization/users/active");
        expect(settings_hash(users.section, "invitations")).toBe("#organization/users/invitations");
        expect(section_tab_of_hash("#organization/users/invitations")).toBe("invitations");
        expect(section_tab_of_hash("#organization/users/nonsense")).toBe("active");
        expect(section_tab_of_hash("#organization/users")).toBe("active");
        expect(section_tab_of_hash("#organization/bots/your-bots")).toBe("your-bots");
        expect(section_tab_of_hash("#organization/bots")).toBe("all-bots");
        // Personal settings open the user's own bots.
        expect(section_tab_of_hash("#settings/bots")).toBe("your-bots");
        expect(section_tab_of_hash("#settings/bots/all-bots")).toBe("all-bots");
        // Sections without tabs have none.
        expect(section_tab_of_hash("#settings/preferences/extra")).toBeUndefined();
        expect(section_tab_of_hash("#settings/nonsense")).toBeUndefined();
        expect(section_tab_of_hash("#feed")).toBeUndefined();
        const preferences = settings_sections.find((section) => section.key === "preferences")!;
        expect(settings_hash(preferences, "active")).toBe("#settings/preferences");
    });

    it("opens renamed sections, as the web app", () => {
        expect(parse_settings_hash("#settings/your-bots")).toMatchObject({
            tab: "settings",
            section: {key: "bots"},
            section_given: true,
            section_tab: "your-bots",
        });
        expect(parse_settings_hash("#organization/bot-list-admin")).toMatchObject({
            section: {key: "bots"},
            section_tab: "all-bots",
        });
        expect(parse_settings_hash("#organization/user-list-admin")).toMatchObject({
            section: {key: "users"},
            section_tab: "active",
        });
    });

    it("ignores other hashes", () => {
        expect(parse_settings_hash("#feed")).toBeUndefined();
        expect(parse_settings_hash("#narrow/channel/9-devel")).toBeUndefined();
        expect(parse_settings_hash("")).toBeUndefined();
        expect(parse_settings_hash("#settingsx")).toBeUndefined();
    });
});
