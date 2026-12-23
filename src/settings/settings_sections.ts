// The sections of the settings overlay, in the order of its
// navigation, and the hashes that open them. They follow zulip/zulip's
// web/templates/settings_overlay.hbs and web/src/settings_sections.ts
// (Apache-2.0): #settings/<section> for personal settings and
// #organization/<section> for organization settings, so links between
// the two clients keep working. A section with tabs, such as the
// users, puts the tab after it, as #organization/users/deactivated.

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
    help_url?: string;
    // Who sees the section, if not everyone, as in the web app. Those
    // who may not change an organization section see it read-only.
    visible_to?: "administrators" | "all_but_guests";
    // Listed after "Show more" for users who are not administrators.
    is_minor?: true;
    // The keys of the section's tabs, as the web app's
    // settings_panel_menu.ts, with the one an absent or unknown key
    // opens.
    tabs?: {keys: readonly string[]; default: string};
};

const users_tabs = ["active", "imported", "deactivated", "invitations"] as const;
const bots_tabs = ["all-bots", "your-bots"] as const;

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
    {
        tab: "settings",
        key: "bots",
        label: () => $t({defaultMessage: "Bots"}),
        icon: "bot",
        tabs: {keys: bots_tabs, default: "your-bots"},
        visible_to: "all_but_guests",
    },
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
        help_url: "/help/create-your-organization-profile",
    },
    {
        tab: "organization",
        key: "organization-settings",
        label: () => $t({defaultMessage: "Organization settings"}),
        icon: "sliders",
        is_minor: true,
    },
    {
        tab: "organization",
        key: "organization-permissions",
        label: () => $t({defaultMessage: "Organization permissions"}),
        icon: "lock",
        is_minor: true,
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
    {
        tab: "organization",
        key: "users",
        label: () => $t({defaultMessage: "Users"}),
        icon: "users",
        tabs: {keys: users_tabs, default: "active"},
        visible_to: "all_but_guests",
    },
    {
        tab: "organization",
        key: "bots",
        label: () => $t({defaultMessage: "Bots"}),
        icon: "bot",
        tabs: {keys: bots_tabs, default: "all-bots"},
        visible_to: "all_but_guests",
    },
    {
        tab: "organization",
        key: "profile-field-settings",
        label: () => $t({defaultMessage: "Custom profile fields"}),
        icon: "contact",
        visible_to: "administrators",
    },
    {
        tab: "organization",
        key: "organization-level-user-defaults",
        label: () => $t({defaultMessage: "Default user settings"}),
        icon: "gear",
        is_minor: true,
    },
    {
        tab: "organization",
        key: "channel-folders",
        label: () => $t({defaultMessage: "Channel folders"}),
        icon: "folder",
        is_minor: true,
    },
    {
        tab: "organization",
        key: "default-channels-list",
        label: () => $t({defaultMessage: "Default channels"}),
        icon: "arrows",
        visible_to: "all_but_guests",
        is_minor: true,
    },
    {
        tab: "organization",
        key: "auth-methods",
        label: () => $t({defaultMessage: "Authentication methods"}),
        icon: "key",
        is_minor: true,
    },
    {
        tab: "organization",
        key: "data-exports-admin",
        label: () => $t({defaultMessage: "Data exports"}),
        icon: "database",
        visible_to: "administrators",
    },
];

export type SettingsRoute = {
    tab: SettingsTab;
    section: SettingsSection;
    // Whether the hash named a known section. Narrow screens show the
    // navigation for a hash without one.
    section_given: boolean;
    // The section's tab, for a section with tabs.
    section_tab: string | undefined;
};

export function first_section(tab: SettingsTab): SettingsSection {
    const section = settings_sections.find((candidate) => candidate.tab === tab);
    if (section === undefined) {
        throw new Error(`No settings section for ${tab}`);
    }
    return section;
}

// Older hashes of sections the web app has renamed, which it opens
// at the new section and tab, as its hash_util.validate_settings_hash.
const renamed_sections: Record<string, {key: string; section_tab: string} | undefined> = {
    "settings/your-bots": {key: "bots", section_tab: "your-bots"},
    "organization/bot-list-admin": {key: "bots", section_tab: "all-bots"},
    "organization/user-list-admin": {key: "users", section_tab: "active"},
};

function valid_section_tab(section: SettingsSection, key: string | undefined): string | undefined {
    if (section.tabs === undefined) {
        return undefined;
    }
    return section.tabs.keys.find((candidate) => candidate === key) ?? section.tabs.default;
}

// The settings route of a location hash, such as "#settings/profile",
// or undefined for another hash. As in the web app, "#settings" and
// an unknown section open the tab's first section, and an absent or
// unknown tab of a section opens its default tab.
export function parse_settings_hash(hash: string): SettingsRoute | undefined {
    const match = /^#(settings|organization)(?:$|\/([^/]*)(?:\/([^/]*))?)/.exec(hash);
    if (match === null) {
        return undefined;
    }
    const tab: SettingsTab = match[1] === "organization" ? "organization" : "settings";
    const renamed = renamed_sections[`${tab}/${match[2]}`];
    const key = renamed?.key ?? match[2];
    const section = settings_sections.find(
        (candidate) => candidate.tab === tab && candidate.key === key,
    );
    if (section === undefined) {
        const first = first_section(tab);
        return {
            tab,
            section: first,
            section_given: false,
            section_tab: valid_section_tab(first, undefined),
        };
    }
    return {
        tab,
        section,
        section_given: true,
        section_tab: valid_section_tab(section, renamed?.section_tab ?? match[3]),
    };
}

// The tab of the settings section a hash opens, if it has tabs.
export function section_tab_of_hash(hash: string): string | undefined {
    return parse_settings_hash(hash)?.section_tab;
}

// The hash of a section, with the given tab or its default tab, for a
// section with tabs.
export function settings_hash(section: SettingsSection, section_tab?: string): string {
    const current_tab = valid_section_tab(section, section_tab);
    return current_tab === undefined
        ? `#${section.tab}/${section.key}`
        : `#${section.tab}/${section.key}/${current_tab}`;
}
