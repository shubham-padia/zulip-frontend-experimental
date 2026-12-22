// What Inbox or Recent conversations shows, on the user's first visit
// to it, as zulip/zulip's introduce_zulip_view_modal.hbs (Apache-2.0).

import "./onboarding_dialogs.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {InboxIcon, RecentIcon} from "../icons.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import {use_app} from "../state/app_context.ts";

export function highlight(chunks: JSX.Element[]): JSX.Element {
    return <b>{chunks}</b>;
}

export function ViewIntroDialog(props: {
    view: "inbox" | "recent";
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const is_inbox = (): boolean => props.view === "inbox";
    // Whether Esc comes back to this view.
    const escape_returns_here = (): boolean =>
        state.user_settings.web_escape_navigates_to_home_view &&
        state.user_settings.web_home_view === (is_inbox() ? "inbox" : "recent_topics");

    return (
        <SettingsDialog
            title={
                is_inbox()
                    ? $t({defaultMessage: "Welcome to your inbox!"})
                    : $t({defaultMessage: "Welcome to recent conversations!"})
            }
            submit_label={$t({defaultMessage: "Got it"})}
            single_button
            on_close={() => {
                props.on_close();
            }}
            over_feed
        >
            <p class="settings-dialog-text">
                {is_inbox()
                    ? $t_jsx(
                          {
                              defaultMessage:
                                  "You’ll see a list of <z-highlight>conversations</z-highlight> where you have <z-highlight>unread messages</z-highlight>, organized by channel.",
                          },
                          {"z-highlight": highlight},
                      )
                    : $t_jsx(
                          {
                              defaultMessage:
                                  "You’ll see a list of <z-highlight>ongoing conversations</z-highlight>.",
                          },
                          {"z-highlight": highlight},
                      )}{" "}
                {$t_jsx(
                    {
                        defaultMessage:
                            "Each conversation is <z-highlight>labeled with a topic</z-highlight> by the person who started it.",
                    },
                    {"z-highlight": highlight},
                )}
            </p>
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage: "Click on a conversation to view it. To return here, you can:",
                })}
            </p>
            <ul class="onboarding-dialog-list">
                <li>
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Use the <z-highlight>back</z-highlight> button in your browser or desktop app.",
                        },
                        {"z-highlight": highlight},
                    )}
                </li>
                <li>
                    {is_inbox()
                        ? $t_jsx(
                              {
                                  defaultMessage:
                                      "Click <z-icon-inbox></z-icon-inbox> <z-highlight>Inbox</z-highlight> in the left sidebar.",
                              },
                              {
                                  "z-icon-inbox": () => (
                                      <InboxIcon class="onboarding-dialog-icon" />
                                  ),
                                  "z-highlight": highlight,
                              },
                          )
                        : $t_jsx(
                              {
                                  defaultMessage:
                                      "Click <z-icon-recent></z-icon-recent> <z-highlight>Recent conversations</z-highlight> in the left sidebar.",
                              },
                              {
                                  "z-icon-recent": () => (
                                      <RecentIcon class="onboarding-dialog-icon" />
                                  ),
                                  "z-highlight": highlight,
                              },
                          )}
                </li>
                <Show when={escape_returns_here()}>
                    <li>
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Use <z-button>Esc</z-button> to go to your home view.",
                            },
                            {
                                "z-button": (chunks) => (
                                    <kbd class="onboarding-dialog-key">{chunks}</kbd>
                                ),
                            },
                        )}
                    </li>
                </Show>
            </ul>
        </SettingsDialog>
    );
}
