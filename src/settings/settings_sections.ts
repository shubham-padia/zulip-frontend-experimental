// The sections of the settings overlay, in the order of its
// navigation, and the hashes that open them. They follow zulip/zulip's
// web/templates/settings_overlay.hbs and web/src/settings_sections.ts
// (Apache-2.0): #settings/<section> for personal settings and
// #organization/<section> for organization settings, so links between
// the two clients keep working.

import {$t} from "../i18n.ts";

export type SettingsTab = "settings" | "organization";

export type SettingsIconName =
    | "user"
    | "lock"
    | "sliders"
    | "bell"
    | "bot"
    | "book"
    | "paperclip"
    | "message"
    | "user-x"
    | "id-card"
    | "smile"
    | "link"
    | "code"
    | "users"
    | "contact"
    | "gear"
    | "folder"
    | "arrows"
    | "key"
    | "database"
    | "building";

export type SettingsSection = {
    tab: SettingsTab;
    // The hash's last part, as in the web app.
    key: string;
    label: () => string;
    icon: SettingsIconName;
    // Shown only to organization administrators, as in the web app.
    // Other organization sections show read-only to everyone.
    admin_only?: boolean;
};

export const settings_sections: SettingsSection[] = [
    {tab: "settings", key: "profile", label: () => $t({defaultMessage: "Profile"}), icon: "user"},
    {
        tab: "settings",
        key: "account-and-privacy",
        label: () => $t({defaultMessage: "Account & privacy"}),
        icon: "lock",
    },
    {
        tab: "settings",
        key: "preferences",
        label: () => $t({defaultMessage: "Preferences"}),
        icon: "sliders",
    },
    {
        tab: "settings",
        key: "notifications",
        label: () => $t({defaultMessage: "Notifications"}),
        icon: "bell",
    },
    {tab: "settings", key: "your-bots", label: () => $t({defaultMessage: "Bots"}), icon: "bot"},
    {
        tab: "settings",
        key: "alert-words",
        label: () => $t({defaultMessage: "Alert words"}),
        icon: "book",
    },
    {
        tab: "settings",
        key: "uploaded-files",
        label: () => $t({defaultMessage: "Uploaded files"}),
        icon: "paperclip",
    },
    {tab: "settings", key: "topics", label: () => $t({defaultMessage: "Topics"}), icon: "message"},
    {
        tab: "settings",
        key: "muted-users",
        label: () => $t({defaultMessage: "Muted users"}),
        icon: "user-x",
    },
    {
        tab: "organization",
        key: "organization-profile",
        label: () => $t({defaultMessage: "Organization profile"}),
        icon: "id-card",
    },
    {
        tab: "organization",
        key: "organization-settings",
        label: () => $t({defaultMessage: "Organization settings"}),
        icon: "sliders",
    },
    {
        tab: "organization",
        key: "organization-permissions",
        label: () => $t({defaultMessage: "Organization permissions"}),
        icon: "lock",
    },
    {
        tab: "organization",
        key: "emoji-settings",
        label: () => $t({defaultMessage: "Custom emoji"}),
        icon: "smile",
    },
    {
        tab: "organization",
        key: "linkifier-settings",
        label: () => $t({defaultMessage: "Linkifiers"}),
        icon: "link",
    },
    {
        tab: "organization",
        key: "playground-settings",
        label: () => $t({defaultMessage: "Code playgrounds"}),
        icon: "code",
    },
    {tab: "organization", key: "users", label: () => $t({defaultMessage: "Users"}), icon: "users"},
    {
        tab: "organization",
        key: "bot-list-admin",
        label: () => $t({defaultMessage: "Bots"}),
        icon: "bot",
    },
    {
        tab: "organization",
        key: "profile-field-settings",
        label: () => $t({defaultMessage: "Custom profile fields"}),
        icon: "contact",
    },
    {
        tab: "organization",
        key: "organization-level-user-defaults",
        label: () => $t({defaultMessage: "Default user settings"}),
        icon: "gear",
    },
    {
        tab: "organization",
        key: "channel-folders",
        label: () => $t({defaultMessage: "Channel folders"}),
        icon: "folder",
    },
    {
        tab: "organization",
        key: "default-channels-list",
        label: () => $t({defaultMessage: "Default channels"}),
        icon: "arrows",
    },
    {
        tab: "organization",
        key: "auth-methods",
        label: () => $t({defaultMessage: "Authentication methods"}),
        icon: "key",
    },
    {
        tab: "organization",
        key: "data-exports-admin",
        label: () => $t({defaultMessage: "Data exports"}),
        icon: "database",
        admin_only: true,
    },
];

export type SettingsRoute = {
    tab: SettingsTab;
    section: SettingsSection;
    // Whether the hash named a known section. Narrow screens show the
    // navigation for a hash without one.
    section_given: boolean;
};

export function first_section(tab: SettingsTab): SettingsSection {
    const section = settings_sections.find((candidate) => candidate.tab === tab);
    if (section === undefined) {
        throw new Error(`No settings section for ${tab}`);
    }
    return section;
}

// The settings route of a location hash, such as "#settings/profile",
// or undefined for another hash. As in the web app, "#settings" and
// an unknown section open the tab's first section.
export function parse_settings_hash(hash: string): SettingsRoute | undefined {
    const match = /^#(settings|organization)(?:$|\/([^/]*))/.exec(hash);
    if (match === null) {
        return undefined;
    }
    const tab: SettingsTab = match[1] === "organization" ? "organization" : "settings";
    const key = match[2];
    const section = settings_sections.find(
        (candidate) => candidate.tab === tab && candidate.key === key,
    );
    return section === undefined
        ? {tab, section: first_section(tab), section_given: false}
        : {tab, section, section_given: true};
}

export function settings_hash(section: SettingsSection): string {
    return `#${section.tab}/${section.key}`;
}
