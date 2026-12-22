// The gear menu's items about the organization's plan, and about
// paying for Zulip, as zulip/zulip's navbar_gear_menu_popover.hbs
// (Apache-2.0). The server's own pages do the rest.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {fetch_billing_access_url} from "../api/billing.ts";
import {get_electron_bridge} from "../desktop_app/electron_bridge.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {CreditCardIcon, HeartIcon, RocketIcon} from "../icons.tsx";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";
import type {PlanOffer} from "../settings/realm_plan.ts";
import {
    PLAN_TYPE_LIMITED,
    PLAN_TYPE_PLUS,
    PLAN_TYPE_STANDARD,
    PLAN_TYPE_STANDARD_FREE,
    has_billing_access,
    is_on_paid_plan,
    is_plan_limited,
    plan_offers,
    realm_plan_type,
} from "../settings/realm_plan.ts";
import {use_app} from "../state/app_context.ts";

import {NavbarMenuLink} from "./navbar_menu.tsx";

const SUPPORT_ZULIP_URL = "https://zulip.com/help/support-zulip-project";

// The plans' names are not translated.
const STANDARD_PLAN_NAME = "Zulip Cloud Standard";
const plan_names = new Map([
    [PLAN_TYPE_LIMITED, "Zulip Cloud Free"],
    [PLAN_TYPE_STANDARD, STANDARD_PLAN_NAME],
    [PLAN_TYPE_STANDARD_FREE, "Zulip Cloud Standard (sponsored)"],
    [PLAN_TYPE_PLUS, "Zulip Cloud Plus"],
]);

// The plan of an organization on Zulip Cloud, for the menu's header.
// A demo organization's menu says that it is one instead.
export function GearMenuPlanName(): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    const plan_name = (): string | undefined =>
        state.is_spectator || state.realm.demo_organization_scheduled_deletion_date !== undefined
            ? undefined
            : plan_names.get(realm_plan_type(state.settings_data) ?? 0);
    return (
        <Show when={plan_name()}>
            {(name) => (
                <a
                    class="gear-menu-header-link navbar-menu-link"
                    href={server_page_url("/plans/")}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {name()}
                </a>
            )}
        </Show>
    );
}

function offer_label(offer: PlanOffer): string {
    const labels: Record<PlanOffer, string> = {
        sponsorship_pending: $t({defaultMessage: "Sponsorship request pending"}),
        upgrade: $t(
            {defaultMessage: "Upgrade to {standard_plan_name}"},
            {standard_plan_name: STANDARD_PLAN_NAME},
        ),
        education_pricing: $t({defaultMessage: "Request education pricing"}),
        sponsorship: $t({defaultMessage: "Request sponsorship"}),
    };
    return labels[offer];
}

export function GearMenuPlanOffers(): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    const offers = createMemo(() => plan_offers(state));
    return (
        <Show when={offers().length > 0}>
            <For each={offers()}>
                {(offer) => (
                    <NavbarMenuLink
                        href={server_page_url(offer === "upgrade" ? "/upgrade/" : "/sponsorship/")}
                        external
                        icon={
                            <Show
                                when={offer === "upgrade"}
                                fallback={<HeartIcon class="popover-menu-item-icon" />}
                            >
                                <RocketIcon class="popover-menu-item-icon" />
                            </Show>
                        }
                        label={offer_label(offer)}
                    />
                )}
            </For>
            <PopoverMenuSeparator />
        </Show>
    );
}

export function GearMenuBillingItems(): JSX.Element {
    const {state, account} = use_app();
    const server_page_url = use_server_page_url();
    const can_bill = createMemo(() => has_billing_access(state));

    // The desktop app opens links in the browser, which may not be
    // signed in to the server, so it needs the page's own address.
    function open_plan_management(event: MouseEvent): void {
        if (get_electron_bridge() === undefined) {
            return;
        }
        event.preventDefault();
        void report_failure(
            state,
            (async () => {
                const url = await fetch_billing_access_url(account);
                window.open(url, "_blank", "noopener,noreferrer");
            })(),
        );
    }

    return (
        <>
            <Show when={can_bill() && is_on_paid_plan(state)}>
                <NavbarMenuLink
                    href={server_page_url("/billing/")}
                    external
                    icon={<CreditCardIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Billing"})}
                />
            </Show>
            <Show when={state.page_params.promote_sponsoring_zulip}>
                <NavbarMenuLink
                    href={SUPPORT_ZULIP_URL}
                    external
                    icon={<HeartIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Support Zulip"})}
                />
            </Show>
            {/* Zulip Cloud has its own pages for this. */}
            <Show when={can_bill() && !state.page_params.corporate_enabled}>
                <NavbarMenuLink
                    href={server_page_url("/self-hosted-billing/")}
                    external
                    icon={<RocketIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Plan management"})}
                    on_click={open_plan_management}
                />
            </Show>
            <Show when={can_bill() && is_plan_limited(state)}>
                <NavbarMenuLink
                    href={server_page_url("/plans/")}
                    external
                    icon={<RocketIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Plans and pricing"})}
                />
            </Show>
        </>
    );
}
