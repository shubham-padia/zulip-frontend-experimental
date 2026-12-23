// Organization settings > Default user settings: the personal
// settings that new users start with, as zulip/zulip's
// web/templates/settings/organization_user_settings_defaults.hbs
// (Apache-2.0). Administrators change them; others see them read-only.

import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";

import {NotificationsForm} from "./notifications_form.tsx";
import {PreferencesForm} from "./preferences_form.tsx";

export function OrganizationLevelUserDefaultsSection(): JSX.Element {
    const {state} = use_app();
    return (
        <div class="organization-level-user-defaults">
            <Show when={is_organization_admin(state)}>
                <SettingsListIntro class="organization-level-user-defaults-intro">
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Configure the <z-link>default personal preference settings</z-link> for new users joining your organization.",
                        },
                        {
                            "z-link": (chunks) => (
                                <a
                                    class="text-link"
                                    href="/help/configure-default-new-user-settings"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {chunks}
                                </a>
                            ),
                        },
                    )}
                </SettingsListIntro>
            </Show>
            <PreferencesForm source="realm_default" />
            <NotificationsForm source="realm_default" />
        </div>
    );
}
