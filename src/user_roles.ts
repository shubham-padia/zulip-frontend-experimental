// The roles of users, by the codes the API takes, as zulip/zulip's
// web/src/settings_config.ts lists them (Apache-2.0).

import {$t} from "./i18n.ts";

export const ROLE_OWNER = 100;
export const ROLE_ADMINISTRATOR = 200;
export const ROLE_MODERATOR = 300;
export const ROLE_MEMBER = 400;
export const ROLE_GUEST = 600;

// In the order of the web app's role menus.
export const role_values = [
    ROLE_GUEST,
    ROLE_MEMBER,
    ROLE_MODERATOR,
    ROLE_ADMINISTRATOR,
    ROLE_OWNER,
] as const;

export function role_name(role: number): string {
    switch (role) {
        case ROLE_OWNER:
            return $t({defaultMessage: "Owner"});
        case ROLE_ADMINISTRATOR:
            return $t({defaultMessage: "Administrator"});
        case ROLE_MODERATOR:
            return $t({defaultMessage: "Moderator"});
        case ROLE_GUEST:
            return $t({defaultMessage: "Guest"});
        default:
            return $t({defaultMessage: "Member"});
    }
}
