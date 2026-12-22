// The dialogs of resolving a topic, as zulip/zulip's
// intro_resolve_topic.hbs and resolve_topic_time_limit_error_modal.hbs
// (Apache-2.0). They outlive the menu or header that opened them, so
// the popover layer holds them.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import {use_app} from "../state/app_context.ts";

import type {ResolveDialog} from "./topic_actions.ts";
import {close_resolve_dialog, do_toggle_topic_resolved, resolve_dialog} from "./topic_actions.ts";

function IntroDialog(props: {dialog: Extract<ResolveDialog, {kind: "intro"}>}): JSX.Element {
    const {actions} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Mark topic as resolved"})}
            submit_label={$t({defaultMessage: "Got it — Confirm"})}
            cancel_label={$t({defaultMessage: "Got it — Cancel"})}
            on_submit={async () => {
                const {topic, message_id} = props.dialog;
                await do_toggle_topic_resolved(actions, topic, message_id);
            }}
            // Resolving closes it, or shows the time limit instead.
            keep_open_on_submit
            on_close={close_resolve_dialog}
            over_feed
        >
            <p class="settings-dialog-text">
                {$t_jsx(
                    {
                        defaultMessage:
                            "You're marking the topic <z-highlight>{topic_name}</z-highlight> as resolved. This adds a ✔ at the beginning of the topic name to let everyone know that this conversation is done. <z-link>Learn more</z-link>",
                    },
                    {
                        topic_name: props.dialog.topic.topic,
                        "z-highlight": (chunks) => <b>{chunks}</b>,
                        "z-link": (chunks) => (
                            <a
                                href="/help/resolve-a-topic"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {chunks}
                            </a>
                        ),
                    },
                )}
            </p>
        </SettingsDialog>
    );
}

// The time limit in its largest whole unit, as the web app's
// get_time_limit_setting_in_appropriate_unit.
export function time_limit_error(limit_seconds: number, is_resolved: boolean): string {
    const minutes = Math.floor(limit_seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (minutes < 60) {
        return is_resolved
            ? $t(
                  {
                      defaultMessage:
                          "You do not have permission to unresolve topics with messages older than {N, plural, one {# minute} other {# minutes}} in this organization.",
                  },
                  {N: minutes},
              )
            : $t(
                  {
                      defaultMessage:
                          "You do not have permission to resolve topics with messages older than {N, plural, one {# minute} other {# minutes}} in this organization.",
                  },
                  {N: minutes},
              );
    }
    if (hours < 24) {
        return is_resolved
            ? $t(
                  {
                      defaultMessage:
                          "You do not have permission to unresolve topics with messages older than {N, plural, one {# hour} other {# hours}} in this organization.",
                  },
                  {N: hours},
              )
            : $t(
                  {
                      defaultMessage:
                          "You do not have permission to resolve topics with messages older than {N, plural, one {# hour} other {# hours}} in this organization.",
                  },
                  {N: hours},
              );
    }
    const days = Math.floor(hours / 24);
    return is_resolved
        ? $t(
              {
                  defaultMessage:
                      "You do not have permission to unresolve topics with messages older than {N, plural, one {# day} other {# days}} in this organization.",
              },
              {N: days},
          )
        : $t(
              {
                  defaultMessage:
                      "You do not have permission to resolve topics with messages older than {N, plural, one {# day} other {# days}} in this organization.",
              },
              {N: days},
          );
}

function TimeLimitDialog(props: {is_resolved: boolean}): JSX.Element {
    const {state} = use_app();
    return (
        <SettingsDialog
            title={
                props.is_resolved
                    ? $t({defaultMessage: "Could not unresolve topic"})
                    : $t({defaultMessage: "Could not resolve topic"})
            }
            cancel_label={$t({defaultMessage: "Close"})}
            on_close={close_resolve_dialog}
            over_feed
        >
            <p class="settings-dialog-text">
                {time_limit_error(
                    state.realm.realm_move_messages_within_stream_limit_seconds ?? 0,
                    props.is_resolved,
                )}{" "}
                {props.is_resolved
                    ? $t({defaultMessage: "Contact a moderator to unresolve this topic."})
                    : $t({defaultMessage: "Contact a moderator to resolve this topic."})}
            </p>
        </SettingsDialog>
    );
}

export function ResolveTopicDialog(): JSX.Element {
    const intro = (): Extract<ResolveDialog, {kind: "intro"}> | undefined => {
        const dialog = resolve_dialog();
        return dialog?.kind === "intro" ? dialog : undefined;
    };
    const time_limit = (): Extract<ResolveDialog, {kind: "time_limit"}> | undefined => {
        const dialog = resolve_dialog();
        return dialog?.kind === "time_limit" ? dialog : undefined;
    };
    return (
        <Portal>
            <Switch>
                <Match when={intro()}>{(dialog) => <IntroDialog dialog={dialog()} />}</Match>
                <Match when={time_limit()}>
                    {(dialog) => <TimeLimitDialog is_resolved={dialog().is_resolved} />}
                </Match>
            </Switch>
        </Portal>
    );
}
