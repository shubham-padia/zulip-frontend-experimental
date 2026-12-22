// The note above every section of a demo organization's settings on
// when the server deletes the organization, for its administrators.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {SettingsBanner, SettingsButton} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin, is_organization_owner} from "../state/permissions.ts";

import {
    DEMO_ORGANIZATIONS_HELP_URL,
    demo_days_remaining,
    demo_deadline_intent,
    demo_deadline_text,
    open_convert_dialog,
} from "./demo_organization.ts";

export function DemoOrganizationWarning(): JSX.Element {
    const {state} = use_app();
    const days_remaining = createMemo(() =>
        is_organization_admin(state) ? demo_days_remaining(state, Date.now()) : undefined,
    );
    return (
        // A number, which may be 0.
        <Show when={days_remaining() !== undefined}>
            <SettingsBanner
                variant={demo_deadline_intent(days_remaining() ?? 0)}
                buttons={
                    <>
                        <ButtonLink
                            variant="secondary"
                            size="small"
                            href={DEMO_ORGANIZATIONS_HELP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Learn more"})}
                        </ButtonLink>
                        <Show when={is_organization_owner(state)}>
                            <SettingsButton
                                variant="quiet"
                                size="compact"
                                on_click={open_convert_dialog}
                            >
                                {$t({defaultMessage: "Convert"})}
                            </SettingsButton>
                        </Show>
                    </>
                }
            >
                {demo_deadline_text(days_remaining() ?? 0)}
            </SettingsBanner>
        </Show>
    );
}
