// Asks the owner of a demo organization, who can sign up without an
// email, to add one before using what needs it.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {email_not_configured} from "../settings/sections/account_data.ts";
import {SettingsBanner, SettingsButton} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

export function AddEmailBanner(props: {
    // Closes the dialog that shows the banner.
    on_leave: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={email_not_configured(state)}>
            <SettingsBanner
                variant="warning"
                buttons={
                    <SettingsButton
                        variant="neutral"
                        size="compact"
                        on_click={() => {
                            props.on_leave();
                            window.location.hash = "#settings/account-and-privacy";
                        }}
                    >
                        {$t({defaultMessage: "Add"})}
                    </SettingsButton>
                }
            >
                {$t({defaultMessage: "Add your email to access this feature."})}
            </SettingsBanner>
        </Show>
    );
}
