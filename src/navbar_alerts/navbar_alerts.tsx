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
import type {HotkeyFeedback} from "../hotkeys/hotkey_feedback.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {CircleAlertIcon, CloseIcon, InfoIcon} from "../icons.tsx";
import {update_user_settings} from "../settings/api/account.ts";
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

import type {ManyUnreads} from "./many_unreads.ts";
import {find_many_unreads} from "./many_unreads.ts";
import {find_percent_muted} from "./muted_messages.ts";
import type {NavbarAlert} from "./navbar_alerts.ts";
import {navbar_alert} from "./navbar_alerts.ts";
import {is_browser_unsupported, is_desktop_app_insecure} from "./outdated_app.ts";

const UPGRADE_NAG_HELP_URL =
    "https://zulip.readthedocs.io/en/latest/overview/release-lifecycle.html#upgrade-nag";

const SUPPORTED_BROWSERS_HELP_URL = "https://zulip.com/help/supported-browsers";
const OUTGOING_MAIL_HELP_URL = "https://zulip.readthedocs.io/en/latest/production/email.html";
const MANAGING_MUTED_CHANNELS_HELP_URL =
    "https://zulip.com/help/mute-a-channel#managing-muted-channels";
const APPS_URL = "https://zulip.com/apps/";

function LearnMoreLink(props: {href: string}): JSX.Element {
    return (
        <a
            class="frame-banner-button navbar-alert-button"
            href={props.href}
            target="_blank"
            rel="noopener noreferrer"
        >
            {$t({defaultMessage: "Learn more"})}
        </a>
    );
}

// Offers to mark everything as read. The web app's text differs when
// the server left out older unread messages.
function ManyUnreadsAlert(props: {many_unreads: ManyUnreads; on_close: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const [marking, set_marking] = createSignal(false);

    async function mark_all_as_read(): Promise<void> {
        set_marking(true);
        if (await report_failure(state, actions.mark_all_as_read("all_messages"))) {
            props.on_close();
        } else {
            // The alert stays, to try again.
            set_marking(false);
        }
    }

    return (
        <>
            <span class="navbar-alert-label">
                {props.many_unreads.is_at_least
                    ? $t(
                          {
                              defaultMessage:
                                  "Welcome back! You have at least {unread_msgs_count} unread messages. Do you want to mark them all as read?",
                          },
                          {unread_msgs_count: props.many_unreads.count},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Welcome back! You have {unread_msgs_count} unread messages. Do you want to mark them all as read?",
                          },
                          {unread_msgs_count: props.many_unreads.count},
                      )}
            </span>
            <span class="navbar-alert-buttons">
                <button
                    type="button"
                    class="frame-banner-button navbar-alert-button"
                    disabled={marking()}
                    onClick={() => {
                        void mark_all_as_read();
                    }}
                >
                    {$t({defaultMessage: "Yes, please!"})}
                </button>
                <button
                    type="button"
                    class="frame-banner-button navbar-alert-button navbar-alert-button-quiet"
                    onClick={() => {
                        props.on_close();
                    }}
                >
                    {$t({defaultMessage: "No, I'll catch up."})}
                </button>
            </span>
        </>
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
                    class="frame-banner-button navbar-alert-button"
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
                    class="frame-banner-button navbar-alert-button navbar-alert-button-quiet"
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

// An alert that leads to one page.
function LinkAlert(props: {
    label: string;
    link_text: string;
    href: string;
    // Whether the page opens in a new tab.
    external?: boolean;
}): JSX.Element {
    return (
        <>
            <span class="navbar-alert-label">{props.label}</span>
            <span class="navbar-alert-buttons">
                <a
                    class="frame-banner-button navbar-alert-button"
                    href={props.href}
                    target={props.external === true ? "_blank" : undefined}
                    rel={props.external === true ? "noopener noreferrer" : undefined}
                >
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
    const outdated_app = {
        is_desktop_app_insecure: is_desktop_app_insecure(navigator.userAgent),
        is_browser_unsupported: is_browser_unsupported(navigator.userAgent),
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
                                        <>
                                            <span class="navbar-alert-label">
                                                {demo_deadline_text(deadline().days_remaining)}
                                            </span>
                                            <span class="navbar-alert-buttons">
                                                <LearnMoreLink href={DEMO_ORGANIZATIONS_HELP_URL} />
                                                <Show when={is_organization_owner(state)}>
                                                    <button
                                                        type="button"
                                                        class="frame-banner-button navbar-alert-button"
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
                                        <>
                                            <span class="navbar-alert-label">
                                                {$t(
                                                    {
                                                        defaultMessage:
                                                            "{truncated_percent_muted_messages}% of your recent messages are muted, which may slow down the app.",
                                                    },
                                                    {
                                                        truncated_percent_muted_messages:
                                                            warning().percent_muted,
                                                    },
                                                )}
                                            </span>
                                            <span class="navbar-alert-buttons">
                                                <LearnMoreLink
                                                    href={MANAGING_MUTED_CHANNELS_HELP_URL}
                                                />
                                                <button
                                                    type="button"
                                                    class="frame-banner-button navbar-alert-button navbar-alert-button-quiet"
                                                    onClick={() => {
                                                        save_muted_messages_alert_dismissal_time(
                                                            Date.now(),
                                                        );
                                                        set_closed(true);
                                                    }}
                                                >
                                                    {$t({defaultMessage: "Dismiss for 3 months"})}
                                                </button>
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
                                            class="frame-banner-button navbar-alert-button navbar-alert-button-quiet"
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
