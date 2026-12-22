// Demo organizations, which the server deletes after some weeks
// unless an owner makes them permanent, as zulip/zulip's
// web/src/demo_organizations_ui.ts (Apache-2.0).

import {createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import type {AppState} from "../state/types.ts";

export const DEMO_ORGANIZATIONS_HELP_URL = "https://zulip.com/help/demo-organizations";

const DAY_MS = 24 * 60 * 60 * 1000;

// The days left until the server deletes the organization, or
// undefined if it is not a demo organization.
export function demo_days_remaining(
    state: Pick<AppState, "realm">,
    now_ms: number,
): number | undefined {
    const deletion_date = state.realm.demo_organization_scheduled_deletion_date;
    return deletion_date === undefined
        ? undefined
        : Math.round(Math.abs(deletion_date * 1000 - now_ms) / DAY_MS);
}

export function demo_deadline_text(days_remaining: number): string {
    return $t(
        {
            defaultMessage:
                "This demo organization will be automatically deleted in {N, plural, one {# day} other {# days}}, unless it's converted into a permanent organization.",
        },
        {N: days_remaining},
    );
}

// The warnings of the deletion turn red in the last week.
export function demo_deadline_intent(days_remaining: number): "danger" | "info" {
    return days_remaining <= 7 ? "danger" : "info";
}

// The domain that the organizations of the server share, such as
// "zulipchat.com" of "https://acme.zulipchat.com".
export function organization_domain(realm_url: string): string {
    return new URL(realm_url).hostname.split(".").slice(1).join(".");
}

// Whether the dialog to make the organization permanent is open. The
// alert above the navbar, the gear menu and the organization
// settings open it.
const [is_open, set_open] = createSignal(false);

export {is_open as is_convert_dialog_open};

export function open_convert_dialog(): void {
    set_open(true);
}

export function close_convert_dialog(): void {
    set_open(false);
}
