// The user groups overlay's hash URLs, as zulip/zulip's web/src/
// hash_util.ts (Apache-2.0) reads and writes them, such as
// "#groups/all" or "#groups/24/hamletcharacters/members".

import {encode_hash_component} from "../narrow_url.ts";
import {is_numeric_string} from "../util.ts";

// Which groups the list shows: those the user is in, every group, or
// the groups of each role.
export type GroupsTab = "your" | "all" | "roles";

// The sections of a group's settings.
export type GroupSettingsTab = "general" | "members" | "permissions";

export type GroupsRoute =
    | {kind: "list"; tab: GroupsTab}
    | {kind: "group"; group_id: number; settings_tab: GroupSettingsTab}
    | {kind: "new"};

const settings_tabs: ReadonlySet<string> = new Set(["general", "members", "permissions"]);

function is_settings_tab(tab: string | undefined): tab is GroupSettingsTab {
    return tab !== undefined && settings_tabs.has(tab);
}

// Undefined for a hash that is not the overlay's. Unknown sections
// show the user's groups, as the web app redirects them there.
export function parse_groups_hash(hash: string): GroupsRoute | undefined {
    const [base, section, , tab] = hash.replace(/^#/, "").split("/", 4);
    if (base !== "groups") {
        return undefined;
    }
    switch (section) {
        case "all":
        case "roles":
            return {kind: "list", tab: section};
        case "new":
            return {kind: "new"};
    }
    if (section !== undefined && is_numeric_string(section)) {
        return {
            kind: "group",
            group_id: Number.parseInt(section, 10),
            settings_tab: is_settings_tab(tab) ? tab : "general",
        };
    }
    return {kind: "list", tab: "your"};
}

export function groups_tab_hash(tab: GroupsTab): string {
    return `#groups/${tab}`;
}

export const new_group_hash = "#groups/new";

// As the web app's group_edit_url.
export function group_edit_hash(
    group: {id: number; name: string},
    settings_tab: GroupSettingsTab = "general",
): string {
    return `#groups/${group.id}/${encode_hash_component(group.name)}/${settings_tab}`;
}
