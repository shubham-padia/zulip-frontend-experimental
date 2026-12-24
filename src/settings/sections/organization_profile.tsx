// Organization settings / Organization profile, as zulip/zulip's
// organization_profile_admin.hbs, admin.ts and realm_logo.ts
// (Apache-2.0): the organization's name, type, description, profile
// picture and logos. The name, type, directory listing and
// description save with Save changes; images upload at once. Owners
// may also deactivate the organization.

import "./organization_settings.css";

import type {JSX} from "@solidjs/web";
import * as z from "zod/mini";

import {ButtonLink} from "../../controls/button.tsx";
import {TextArea, text_area_formats} from "../../controls/text_area.tsx";
import {$t} from "../../i18n.ts";
import {ExternalLinkIcon} from "../../icons.tsx";
import {RealmIcon} from "../../layout/realm_icon.tsx";
import {use_app} from "../../state/app_context.ts";
import {
    delete_realm_icon,
    delete_realm_logo,
    upload_realm_icon,
    upload_realm_logo,
} from "../api/realm.ts";
import {ImageUploadWidget} from "../controls/image_upload_widget.tsx";
import {create_pending_changes} from "../pending_changes.tsx";
import {org_type_options} from "../realm_settings_data.ts";
import {
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {UpgradeBanner} from "../upgrade_banner.tsx";

import {DeactivateOrganization} from "./deactivate_organization.tsx";
import {
    AdminOnlyBanner,
    RealmSubsection,
    create_realm_field,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

export function OrganizationProfile(): JSX.Element {
    return (
        <div class="realm-settings-section">
            <AdminOnlyBanner />
            <ProfileSettings />
            <LogoSettings />
            <DeactivateOrganization />
        </div>
    );
}

function ProfileSettings(): JSX.Element {
    const {state, account} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("organization_profile");
    const can_edit = (): boolean => permissions.is_admin();
    const name = create_realm_field(pending, "name", z.string(), "");
    const org_type = create_realm_field(pending, "org_type", z.number(), 0);
    const in_directory = create_realm_field(
        pending,
        "want_advertise_in_communities_directory",
        z.boolean(),
        false,
    );
    const description = create_realm_field(pending, "description", z.string(), "");
    const icon_url = use_realm_setting("realm_icon_url", z.string(), "");
    const icon_source = use_realm_setting("realm_icon_source", z.string(), "G");
    const max_icon_size = use_realm_setting("max_icon_file_size_mib", z.number(), 5);

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Organization profile"})}
            help_url={help_url("create-your-organization-profile")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() =>
                name.value().trim() === ""
                    ? $t({defaultMessage: "Organization name cannot be empty."})
                    : false
            }
            build_request={() => request_from_changes(pending)}
        >
            <SettingsField label={$t({defaultMessage: "Organization name"})} for_id="id_realm_name">
                <SettingsTextInput
                    id="id_realm_name"
                    value={name.value()}
                    maxlength={40}
                    disabled={!can_edit()}
                    on_input={name.set}
                />
            </SettingsField>
            <SettingsField
                label={$t({defaultMessage: "Organization type"})}
                for_id="id_realm_org_type"
                help_url={help_url("organization-type")}
            >
                <SettingsSelect
                    id="id_realm_org_type"
                    value={String(org_type.value())}
                    options={org_type_options(org_type.server())}
                    disabled={!can_edit()}
                    on_change={(value) => {
                        org_type.set(Number.parseInt(value, 10));
                    }}
                />
            </SettingsField>
            <SettingsCheckbox
                label={$t({
                    defaultMessage: "Advertise organization in the Zulip communities directory",
                })}
                help_url={help_url("communities-directory")}
                checked={in_directory.value()}
                disabled={!can_edit()}
                on_change={in_directory.set}
            />
            <SettingsField
                label={$t({defaultMessage: "Organization description"})}
                for_id="id_realm_description"
            >
                <TextArea
                    formats={text_area_formats}
                    id="id_realm_description"
                    class={[
                        "realm-description-input",
                        {
                            "realm-description-missing":
                                can_edit() && description.value().trim() === "",
                        },
                    ]}
                    value={description.value()}
                    maxlength={1000}
                    rows={2}
                    max_rows={5}
                    disabled={!can_edit()}
                    on_input={description.set}
                />
            </SettingsField>
            <div class="realm-profile-picture">
                <p class="realm-profile-picture-label">
                    {$t({defaultMessage: "Organization profile picture"})}
                </p>
                <ImageUploadWidget
                    class="realm-icon-upload"
                    image_url={icon_url()}
                    upload_text={$t({defaultMessage: "Upload icon"})}
                    delete_text={$t({defaultMessage: "Delete icon"})}
                    editable={can_edit()}
                    can_delete={icon_source() === "U"}
                    max_size_mib={max_icon_size()}
                    crop_target="realm_icon"
                    fallback={
                        <RealmIcon
                            class="image-upload-image realm-icon-upload-tile"
                            icon_url={icon_url()}
                            uploaded={false}
                            realm_name={state.realm.realm_name}
                        />
                    }
                    on_upload={async (file) => {
                        await upload_realm_icon(account, file);
                    }}
                    on_delete={async () => {
                        await delete_realm_icon(account);
                    }}
                />
            </div>
            <div>
                {" "}
                <ButtonLink
                    variant="secondary"
                    class="realm-preview-link"
                    href={`${state.realm.realm_url}/login/?preview=true`}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <ExternalLinkIcon class="realm-preview-icon" />
                    {$t({defaultMessage: "Preview organization profile"})}
                </ButtonLink>
            </div>
        </RealmSubsection>
    );
}

// The logo of the light theme, or with `night`, of the dark theme.
function RealmLogoUpload(props: {night: boolean}): JSX.Element {
    const {account} = use_app();
    const permissions = use_realm_permissions();
    const plan_is_not_limited = use_realm_setting("zulip_plan_is_not_limited", z.boolean(), true);
    const can_edit = (): boolean => permissions.is_admin() && plan_is_not_limited();
    const logo_url = use_realm_setting("realm_logo_url", z.string(), "");
    const logo_source = use_realm_setting("realm_logo_source", z.string(), "D");
    const night_logo_url = use_realm_setting("realm_night_logo_url", z.string(), "");
    const night_logo_source = use_realm_setting("realm_night_logo_source", z.string(), "D");
    const max_logo_size = use_realm_setting("max_logo_file_size_mib", z.number(), 5);
    // Without a dark theme logo of its own, the dark theme shows the
    // light theme's uploaded logo, as the web app does.
    const shown_night_logo_url = (): string =>
        night_logo_source() === "D" && logo_source() !== "D" ? logo_url() : night_logo_url();
    return (
        <ImageUploadWidget
            class={
                props.night
                    ? "realm-logo-upload realm-logo-night"
                    : "realm-logo-upload realm-logo-day"
            }
            image_url={props.night ? shown_night_logo_url() : logo_url()}
            upload_text={$t({defaultMessage: "Upload logo"})}
            delete_text={$t({defaultMessage: "Delete logo"})}
            editable={can_edit()}
            can_delete={(props.night ? night_logo_source() : logo_source()) !== "D"}
            max_size_mib={max_logo_size()}
            crop_target="realm_logo"
            on_upload={async (file) => {
                await upload_realm_logo(account, file, props.night);
            }}
            on_delete={async () => {
                await delete_realm_logo(account, props.night);
            }}
        />
    );
}

function LogoSettings(): JSX.Element {
    const help_url = use_help_url();
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Organization logo"})}
            help_url={help_url("create-your-organization-profile#add-a-wide-logo")}
        >
            <UpgradeBanner />
            <p class="realm-section-text">
                {$t({
                    defaultMessage:
                        "A wide logo for the upper left corner of the app (at least 800×80 pixels recommended).",
                })}
            </p>
            <div class="realm-logo-group">
                <div class="realm-logo-block">
                    <p class="realm-logo-title">{$t({defaultMessage: "Light theme logo"})}</p>
                    <RealmLogoUpload night={false} />
                </div>
                <div class="realm-logo-block">
                    <p class="realm-logo-title">{$t({defaultMessage: "Dark theme logo"})}</p>
                    <RealmLogoUpload night />
                </div>
            </div>
        </SettingsSubsection>
    );
}
