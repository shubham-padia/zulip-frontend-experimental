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
import type {HotkeyFeedback} from "../hotkeys/hotkey_feedback.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {update_user_settings} from "../settings/api/user_settings.ts";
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

// The time zone changes, or the offer ends, with the server's event
// about the setting, which also takes the alert away.
function TimeZoneOffer(props: {time_zone: string}): JSX.Element {
    const {state, account} = use_app();
    const [saving, set_saving] = createSignal(false);

    async function save(
        settings: Record<string, string | boolean>,
        done: HotkeyFeedback,
        failed: HotkeyFeedback,
    ): Promise<void> {
        set_saving(true);
        try {
            await update_user_settings(account, settings);
            hotkey_feedback(state).show(done);
        } catch {
            hotkey_feedback(state).show(failed);
        }
        set_saving(false);
    }

    return (
        <>
            <span class="navbar-alert-label">
                {$t(
                    {
                        defaultMessage:
                            "Your computer's time zone differs from your Zulip profile. Update your time zone to {browser_time_zone}?",
                    },
                    {browser_time_zone: props.time_zone},
                )}
            </span>
            <span class="navbar-alert-buttons">
                <button
                    type="button"
                    class="navbar-alert-button"
                    disabled={saving()}
                    onClick={() => {
                        const time_zone = props.time_zone;
                        void save(
                            {timezone: time_zone},
                            {
                                title: $t({defaultMessage: "Time zone updated"}),
                                text: $t(
                                    {defaultMessage: "Your time zone was updated to {time_zone}."},
                                    {time_zone},
                                ),
                            },
                            {
                                title: $t({defaultMessage: "Could not update time zone"}),
                                text: $t({
                                    defaultMessage: "Unexpected error updating the timezone.",
                                }),
                            },
                        );
                    }}
                >
                    {$t({defaultMessage: "Yes, please!"})}
                </button>
                <button
                    type="button"
                    class="navbar-alert-button navbar-alert-button-quiet"
                    disabled={saving()}
                    onClick={() => {
                        void save(
                            {web_suggest_update_timezone: false},
                            {
                                title: $t({defaultMessage: "Setting updated"}),
                                text: $t({
                                    defaultMessage:
                                        "You will no longer be prompted to update your time zone.",
                                }),
                            },
                            {
                                title: $t({defaultMessage: "Unable to update setting"}),
                                text: $t({
                                    defaultMessage: "There was an error updating the setting.",
                                }),
                            },
                        );
                    }}
                >
                    {$t({defaultMessage: "No, don't ask again."})}
                </button>
            </span>
        </>
    );
}

// An alert that leads to a page of the settings.
function SettingsAlert(props: {label: string; link_text: string; href: string}): JSX.Element {
    return (
        <>
            <span class="navbar-alert-label">{props.label}</span>
            <span class="navbar-alert-buttons">
                <a class="navbar-alert-button" href={props.href}>
                    {props.link_text}
                </a>
            </span>
        </>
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
                                <Match when={time_zone_offer(current())}>
                                    {(offer) => <TimeZoneOffer time_zone={offer().time_zone} />}
                                </Match>
                                <Match when={current().kind === "organization_profile_incomplete"}>
                                    <SettingsAlert
                                        label={$t({
                                            defaultMessage:
                                                "Complete your organization profile, which is displayed on your organization's registration and login pages.",
                                        })}
                                        link_text={$t({defaultMessage: "Edit profile"})}
                                        href="#organization/organization-profile"
                                    />
                                </Match>
                                <Match when={current().kind === "profile_missing_required_fields"}>
                                    <SettingsAlert
                                        label={$t({
                                            defaultMessage:
                                                "Your profile is missing required fields.",
                                        })}
                                        link_text={$t({defaultMessage: "Edit your profile"})}
                                        href="#settings/profile"
                                    />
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

function time_zone_offer(
    alert: NavbarAlert,
): Extract<NavbarAlert, {kind: "time_zone_offer"}> | undefined {
    return alert.kind === "time_zone_offer" ? alert : undefined;
}

function alert_intent(alert: NavbarAlert): "danger" | "warning" | "info" {
    switch (alert.kind) {
        case "demo_organization_deadline":
            return demo_deadline_intent(alert.days_remaining);
        case "server_needs_upgrade":
            return "danger";
        case "profile_missing_required_fields":
            return "warning";
        default:
            return "info";
    }
}
