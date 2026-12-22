// Who may change what in the settings overlay, from the current
// user's role, as zulip/zulip's web/src/settings_data.ts
// (Apache-2.0). The server checks every change again.

import type {AppState} from "../state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_OWNER} from "../user_roles.ts";

// Roles, as the API's role values.

function current_role(state: AppState): number | undefined {
    return state.users[state.current_user_id]?.role;
}

export function is_organization_owner(state: AppState): boolean {
    return current_role(state) === ROLE_OWNER;
}

export function is_organization_admin(state: AppState): boolean {
    const role = current_role(state);
    return role !== undefined && role <= ROLE_ADMINISTRATOR;
}
