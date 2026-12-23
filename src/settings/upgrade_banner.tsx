// Shown where a setting needs a better plan, as zulip/zulip's
// upgrade_tip_widget.hbs and settings_banner.ts (Apache-2.0). Guests
// do not see it.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";

import {is_business_organization, is_plan_limited, user_has_billing_access} from "./realm_plan.ts";
import {SettingsBanner} from "./settings_controls.tsx";

function UpgradeButtons(): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    return (
        <>
            <ButtonLink
                variant="secondary"
                size="small"
                href={server_page_url("/upgrade/")}
                target="_blank"
                rel="noopener noreferrer"
            >
                {$t({defaultMessage: "Upgrade"})}
            </ButtonLink>
            <Show when={!is_business_organization(state)}>
                <ButtonLink
                    variant="quiet"
                    size="small"
                    href={server_page_url("/sponsorship/")}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {$t({defaultMessage: "Request sponsorship"})}
                </ButtonLink>
            </Show>
        </>
    );
}

export function UpgradeBanner(): JSX.Element {
    const {state} = use_app();
    // Only those who can do something about it are asked to.
    const can_upgrade = createMemo(() => user_has_billing_access(state));
    return (
        <Show when={is_plan_limited(state) && !is_current_user_guest(state)}>
            <SettingsBanner
                variant={can_upgrade() ? "info" : "neutral"}
                buttons={can_upgrade() ? <UpgradeButtons /> : undefined}
            >
                {$t({defaultMessage: "Available on Zulip Cloud Standard."})}
            </SettingsBanner>
        </Show>
    );
}
