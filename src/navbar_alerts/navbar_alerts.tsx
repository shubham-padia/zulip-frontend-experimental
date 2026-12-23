// The alert bar above the navbar, as zulip/zulip's
// #navbar_alerts_wrapper (Apache-2.0).

import "../controls/frame_banner.css";
import "./navbar_alerts.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    onSettled,
    untrack,
} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {
    DEMO_ORGANIZATIONS_HELP_URL,
    demo_deadline_intent,
    demo_deadline_text,
    open_convert_dialog,
} from "../demo_organizations/demo_organization.ts";
import {$t} from "../i18n.ts";
import {CircleAlertIcon, CloseIcon, InfoIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_owner} from "../state/permissions.ts";
import {
    load_muted_messages_alert_dismissal_time,
    save_muted_messages_alert_dismissal_time,
} from "../storage/muted_messages_alert_storage.ts";
import {
    load_upgrade_nag_dismissal_time,
    save_upgrade_nag_dismissal_time,
} from "../storage/upgrade_nag_storage.ts";

import {AlertBody, AlertButton, AlertLink, LearnMoreLink} from "./alert_parts.tsx";
import type {ManyUnreads} from "./many_unreads.ts";
import {find_many_unreads} from "./many_unreads.ts";
import {ManyUnreadsAlert} from "./many_unreads_alert.tsx";
import {find_percent_muted} from "./muted_messages.ts";
import type {NavbarAlert} from "./navbar_alerts.ts";
import {navbar_alert} from "./navbar_alerts.ts";
import {is_browser_unsupported_old_version, is_desktop_app_insecure} from "./outdated_app.ts";
import {TimeZoneOffer} from "./time_zone_alert.tsx";

const UPGRADE_NAG_HELP_URL =
    "https://zulip.readthedocs.io/en/latest/overview/release-lifecycle.html#upgrade-nag";

const SUPPORTED_BROWSERS_HELP_URL = "https://zulip.com/help/supported-browsers";
const OUTGOING_MAIL_HELP_URL = "https://zulip.readthedocs.io/en/latest/production/email.html";
const MANAGING_MUTED_CHANNELS_HELP_URL =
    "https://zulip.com/help/mute-a-channel#managing-muted-channels";
const APPS_URL = "https://zulip.com/apps/";

// An alert that leads to one page.
function LinkAlert(props: {
    label: string;
    link_text: string;
    href: string;
    external?: boolean;
}): JSX.Element {
    return (
        <AlertBody label={props.label}>
            <AlertLink
                label={props.link_text}
                href={props.href}
                external={props.external === true}
            />
        </AlertBody>
    );
}

export function NavbarAlerts(): JSX.Element {
    const {state} = use_app();
    const [dismissed_at, set_dismissed_at] = createSignal(load_upgrade_nag_dismissal_time());
    // As in the web app, closing an alert hides it until the next
    // page load.
    const [closed, set_closed] = createSignal(false);
    const outdated_app = {
        is_desktop_app_insecure: is_desktop_app_insecure(navigator.userAgent),
        is_browser_unsupported_old_version: is_browser_unsupported_old_version(navigator.userAgent),
    };
    const [many_unreads, set_many_unreads] = createSignal<ManyUnreads | undefined>(undefined);
    const [percent_muted, set_percent_muted] = createSignal<number | undefined>(undefined);
    const alert = createMemo(() =>
        closed()
            ? undefined
            : navbar_alert(state, Date.now(), {
                  ...outdated_app,
                  upgrade_nag_dismissed_at: dismissed_at(),
                  many_unreads: many_unreads(),
                  percent_muted: percent_muted(),
              }),
    );
    // As in the web app, only a page load offers to mark everything as
    // read, so that catching up does not bring the alert back.
    onSettled(() => {
        void (async () => {
            try {
                set_many_unreads(await find_many_unreads(state, Date.now()));
            } catch {
                // The offer is not worth reporting an error for.
            }
        })();
    });
    // As in the web app, counted once, when Recent conversations has
    // its first messages.
    let has_counted_muted = false;
    createEffect(
        () => state.recent_view_history.status === "loaded",
        (is_loaded) => {
            if (is_loaded && !has_counted_muted) {
                has_counted_muted = true;
                set_percent_muted(
                    untrack(() =>
                        find_percent_muted(
                            state,
                            Date.now(),
                            load_muted_messages_alert_dismissal_time(),
                        ),
                    ),
                );
            }
        },
    );
    return (
        <div class="navbar-alerts">
            <Show when={alert()}>
                {(current) => (
                    <div
                        class={[
                            "navbar-alert frame-banner frame-colors",
                            `frame-banner-${alert_intent(current())}`,
                        ]}
                        role="alert"
                    >
                        <Show
                            when={alert_intent(current()) === "info"}
                            fallback={<CircleAlertIcon class="frame-banner-icon" />}
                        >
                            <InfoIcon class="frame-banner-icon" />
                        </Show>
                        <div class="navbar-alert-content">
                            <Switch>
                                <Match when={demo_deadline(current())}>
                                    {(deadline) => (
                                        <AlertBody
                                            label={demo_deadline_text(deadline().days_remaining)}
                                        >
                                            <LearnMoreLink href={DEMO_ORGANIZATIONS_HELP_URL} />
                                            <Show when={is_organization_owner(state)}>
                                                <AlertButton
                                                    label={$t({defaultMessage: "Convert"})}
                                                    on_click={() => {
                                                        open_convert_dialog();
                                                    }}
                                                />
                                            </Show>
                                        </AlertBody>
                                    )}
                                </Match>
                                <Match when={current().kind === "desktop_app_insecure"}>
                                    <LinkAlert
                                        label={$t({
                                            defaultMessage:
                                                "Zulip Desktop is not updating automatically. Please upgrade for security updates and other improvements.",
                                        })}
                                        link_text={$t({
                                            defaultMessage: "Download the latest version",
                                        })}
                                        href={APPS_URL}
                                        external
                                    />
                                </Match>
                                <Match when={current().kind === "browser_unsupported"}>
                                    <LinkAlert
                                        label={$t({
                                            defaultMessage:
                                                "Because you're using an unsupported or very old browser, Zulip may not work as expected.",
                                        })}
                                        link_text={$t({defaultMessage: "Learn more"})}
                                        href={SUPPORTED_BROWSERS_HELP_URL}
                                        external
                                    />
                                </Match>
                                <Match when={current().kind === "outgoing_mail_unconfigured"}>
                                    <LinkAlert
                                        label={$t({
                                            defaultMessage:
                                                "Zulip needs to send email to confirm users' addresses and send notifications.",
                                        })}
                                        link_text={$t({
                                            defaultMessage: "Configuration instructions",
                                        })}
                                        href={OUTGOING_MAIL_HELP_URL}
                                        external
                                    />
                                </Match>
                                <Match when={many_unreads_offer(current())}>
                                    {(offer) => (
                                        <ManyUnreadsAlert
                                            many_unreads={offer().many_unreads}
                                            on_close={() => {
                                                set_closed(true);
                                            }}
                                        />
                                    )}
                                </Match>
                                <Match when={time_zone_offer(current())}>
                                    {(offer) => <TimeZoneOffer time_zone={offer().time_zone} />}
                                </Match>
                                <Match when={current().kind === "organization_profile_incomplete"}>
                                    <LinkAlert
                                        label={$t({
                                            defaultMessage:
                                                "Complete your organization profile, which is displayed on your organization's registration and login pages.",
                                        })}
                                        link_text={$t({defaultMessage: "Edit profile"})}
                                        href="#organization/organization-profile"
                                    />
                                </Match>
                                <Match when={current().kind === "profile_missing_required_fields"}>
                                    <LinkAlert
                                        label={$t({
                                            defaultMessage:
                                                "Your profile is missing required fields.",
                                        })}
                                        link_text={$t({defaultMessage: "Edit your profile"})}
                                        href="#settings/profile"
                                    />
                                </Match>
                                <Match when={most_messages_muted(current())}>
                                    {(warning) => (
                                        <AlertBody
                                            label={$t(
                                                {
                                                    defaultMessage:
                                                        "{truncated_percent_muted_messages}% of your recent messages are muted, which may slow down the app.",
                                                },
                                                {
                                                    truncated_percent_muted_messages:
                                                        warning().percent_muted,
                                                },
                                            )}
                                        >
                                            <LearnMoreLink
                                                href={MANAGING_MUTED_CHANNELS_HELP_URL}
                                            />
                                            <AlertButton
                                                label={$t({defaultMessage: "Dismiss for 3 months"})}
                                                quiet
                                                on_click={() => {
                                                    save_muted_messages_alert_dismissal_time(
                                                        Date.now(),
                                                    );
                                                    set_closed(true);
                                                }}
                                            />
                                        </AlertBody>
                                    )}
                                </Match>
                                <Match when={current().kind === "server_needs_upgrade"}>
                                    <AlertBody
                                        label={$t({
                                            defaultMessage:
                                                "This Zulip server is running an old version and should be upgraded.",
                                        })}
                                    >
                                        <LearnMoreLink href={UPGRADE_NAG_HELP_URL} />
                                        <AlertButton
                                            label={$t({defaultMessage: "Dismiss for a week"})}
                                            quiet
                                            on_click={() => {
                                                const now = Date.now();
                                                save_upgrade_nag_dismissal_time(now);
                                                set_dismissed_at(now);
                                            }}
                                        />
                                    </AlertBody>
                                </Match>
                            </Switch>
                        </div>
                        <IconButton
                            class="navbar-alert-close"
                            label={$t({defaultMessage: "Close"})}
                            icon={CloseIcon}
                            onClick={() => {
                                set_closed(true);
                            }}
                        />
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

function many_unreads_offer(
    alert: NavbarAlert,
): Extract<NavbarAlert, {kind: "many_unreads"}> | undefined {
    return alert.kind === "many_unreads" ? alert : undefined;
}

function most_messages_muted(
    alert: NavbarAlert,
): Extract<NavbarAlert, {kind: "most_messages_muted"}> | undefined {
    return alert.kind === "most_messages_muted" ? alert : undefined;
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
        case "desktop_app_insecure":
        case "browser_unsupported":
        case "outgoing_mail_unconfigured":
        case "profile_missing_required_fields":
        case "most_messages_muted":
            return "warning";
        default:
            return "info";
    }
}
