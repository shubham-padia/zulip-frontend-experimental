// The alert that offers to update the time zone in the user's
// profile to the computer's.

import type {JSX} from "@solidjs/web";
import {createSignal} from "solid-js";

import type {HotkeyFeedback} from "../hotkeys/hotkey_feedback.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {update_user_settings} from "../settings/api/account.ts";
import {use_app} from "../state/app_context.ts";

import {AlertBody, AlertButton} from "./alert_parts.tsx";

// The time zone changes, or the offer ends, with the server's event
// about the setting, which also takes the alert away.
export function TimeZoneOffer(props: {time_zone: string}): JSX.Element {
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
            hotkey_feedback(state).show({...done, kind: "done"});
        } catch {
            hotkey_feedback(state).show({...failed, kind: "failed"});
        }
        set_saving(false);
    }

    return (
        <AlertBody
            label={$t(
                {
                    defaultMessage:
                        "Your computer's time zone differs from your Zulip profile. Update your time zone to {browser_time_zone}?",
                },
                {browser_time_zone: props.time_zone},
            )}
        >
            <AlertButton
                label={$t({defaultMessage: "Yes, please!"})}
                disabled={saving()}
                on_click={() => {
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
            />
            <AlertButton
                label={$t({defaultMessage: "No, don't ask again."})}
                quiet
                disabled={saving()}
                on_click={() => {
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
            />
        </AlertBody>
    );
}
