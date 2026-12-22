// How to go back to the settings of the first channel that the user
// created, as zulip/zulip's first_stream_created_modal.hbs
// (Apache-2.0).

import "./onboarding_dialogs.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import type {ChannelInfo} from "../state/types.ts";

import {highlight} from "./onboarding_text.tsx";

export function FirstChannelDialog(props: {
    channel: ChannelInfo;
    on_close: () => void;
}): JSX.Element {
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Channel created!"})}
            submit_label={$t({defaultMessage: "Continue"})}
            single_button
            on_close={() => {
                props.on_close();
            }}
            over_feed
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "You will now see the channel you created. To go back to channel settings, you can:",
                })}
            </p>
            <ul class="onboarding-dialog-list">
                <li>
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Click on <z-stream></z-stream> at the top of your Zulip window.",
                        },
                        {
                            "z-stream": () => (
                                <b>
                                    <ChannelIcon
                                        class="onboarding-dialog-icon"
                                        channel={props.channel}
                                    />{" "}
                                    {props.channel.name}
                                </b>
                            ),
                        },
                    )}
                </li>
                <li>
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Use the <z-highlight>back</z-highlight> button in your browser or desktop app.",
                        },
                        {"z-highlight": highlight},
                    )}
                </li>
            </ul>
        </SettingsDialog>
    );
}
