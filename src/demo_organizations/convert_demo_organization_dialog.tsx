// The dialog that makes a demo organization permanent, at a URL that
// its owner chooses, as zulip/zulip's
// convert_demo_organization_form.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {leave_for_page} from "../leave_page.ts";
import {convert_demo_organization} from "../settings/api/realm.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {email_not_configured} from "../settings/sections/account_data.ts";
import {SettingsField, SettingsTextInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

import {AddEmailBanner} from "./add_email_banner.tsx";
import {
    close_convert_dialog,
    is_convert_dialog_open,
    organization_domain,
} from "./demo_organization.ts";

function ConvertForm(): JSX.Element {
    const {state, account} = use_app();
    const [subdomain, set_subdomain] = createSignal("");
    const input_id = createUniqueId();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Make organization permanent"})}
            help_url="/help/demo-organizations#convert-a-demo-organization-to-a-permanent-organization"
            submit_label={$t({defaultMessage: "Convert"})}
            submit_disabled={email_not_configured(state) || subdomain().trim() === ""}
            on_submit={async () => {
                leave_for_page(await convert_demo_organization(account, subdomain().trim()));
            }}
            on_close={close_convert_dialog}
        >
            <AddEmailBanner on_leave={close_convert_dialog} />
            <p>
                {$t({
                    defaultMessage:
                        "Everyone will need to log in again at the new URL for your organization.",
                })}
            </p>
            <SettingsField label={$t({defaultMessage: "Organization URL"})} for_id={input_id}>
                <div class="settings-input-with-suffix">
                    <SettingsTextInput
                        id={input_id}
                        value={subdomain()}
                        placeholder={$t({defaultMessage: "acme"})}
                        disabled={email_not_configured(state)}
                        on_input={set_subdomain}
                    />
                    <span class="settings-input-suffix">
                        .{organization_domain(state.realm.realm_url)}
                    </span>
                </div>
            </SettingsField>
        </SettingsDialog>
    );
}

export function ConvertDemoOrganizationDialog(): JSX.Element {
    return (
        <Show when={is_convert_dialog_open()}>
            <ConvertForm />
        </Show>
    );
}
