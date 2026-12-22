// The alert bar above the navbar, as zulip/zulip's
// #navbar_alerts_wrapper (Apache-2.0).

import "./navbar_alerts.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {
    DEMO_ORGANIZATIONS_HELP_URL,
    demo_deadline_intent,
    demo_deadline_text,
    open_convert_dialog,
} from "../demo_organizations/demo_organization.ts";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {is_organization_owner} from "../settings/settings_permissions.ts";
import {use_app} from "../state/app_context.ts";
import {
    load_upgrade_nag_dismissal_time,
    save_upgrade_nag_dismissal_time,
} from "../storage/upgrade_nag_storage.ts";

import type {NavbarAlert} from "./navbar_alerts.ts";
import {navbar_alert} from "./navbar_alerts.ts";

const UPGRADE_NAG_HELP_URL =
    "https://zulip.readthedocs.io/en/latest/overview/release-lifecycle.html#upgrade-nag";

function LearnMoreLink(props: {href: string}): JSX.Element {
    return (
        <a class="navbar-alert-button" href={props.href} target="_blank" rel="noopener noreferrer">
            {$t({defaultMessage: "Learn more"})}
        </a>
    );
}

export function NavbarAlerts(): JSX.Element {
    const {state} = use_app();
    const [dismissed_at, set_dismissed_at] = createSignal(load_upgrade_nag_dismissal_time());
    // As in the web app, closing an alert hides it until the next
    // page load.
    const [closed, set_closed] = createSignal(false);
    const alert = createMemo(() =>
        closed() ? undefined : navbar_alert(state, Date.now(), dismissed_at()),
    );
    return (
        <div class="navbar-alerts">
            <Show when={alert()}>
                {(current) => (
                    <div
                        class={["navbar-alert", `navbar-alert-${alert_intent(current())}`]}
                        role="alert"
                    >
                        <div class="navbar-alert-content">
                            <Switch>
                                <Match when={demo_deadline(current())}>
                                    {(deadline) => (
                                        <>
                                            <span class="navbar-alert-label">
                                                {demo_deadline_text(deadline().days_remaining)}
                                            </span>
                                            <span class="navbar-alert-buttons">
                                                <LearnMoreLink href={DEMO_ORGANIZATIONS_HELP_URL} />
                                                <Show when={is_organization_owner(state)}>
                                                    <button
                                                        type="button"
                                                        class="navbar-alert-button"
                                                        onClick={() => {
                                                            open_convert_dialog();
                                                        }}
                                                    >
                                                        {$t({defaultMessage: "Convert"})}
                                                    </button>
                                                </Show>
                                            </span>
                                        </>
                                    )}
                                </Match>
                                <Match when={current().kind === "server_needs_upgrade"}>
                                    <span class="navbar-alert-label">
                                        {$t({
                                            defaultMessage:
                                                "This Zulip server is running an old version and should be upgraded.",
                                        })}
                                    </span>
                                    <span class="navbar-alert-buttons">
                                        <LearnMoreLink href={UPGRADE_NAG_HELP_URL} />
                                        <button
                                            type="button"
                                            class="navbar-alert-button navbar-alert-button-quiet"
                                            onClick={() => {
                                                const now = Date.now();
                                                save_upgrade_nag_dismissal_time(now);
                                                set_dismissed_at(now);
                                            }}
                                        >
                                            {$t({defaultMessage: "Dismiss for a week"})}
                                        </button>
                                    </span>
                                </Match>
                            </Switch>
                        </div>
                        <button
                            type="button"
                            class="navbar-alert-close"
                            aria-label={$t({defaultMessage: "Close"})}
                            onClick={() => {
                                set_closed(true);
                            }}
                        >
                            <CloseIcon class="navbar-alert-close-icon" />
                        </button>
                    </div>
                )}
            </Show>
        </div>
    );
}

function demo_deadline(
    alert: NavbarAlert,
): Extract<NavbarAlert, {kind: "demo_organization_deadline"}> | undefined {
    return alert.kind === "demo_organization_deadline" ? alert : undefined;
}

function alert_intent(alert: NavbarAlert): "danger" | "info" {
    return alert.kind === "demo_organization_deadline"
        ? demo_deadline_intent(alert.days_remaining)
        : "danger";
}
