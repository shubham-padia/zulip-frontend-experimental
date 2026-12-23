// Where Zulip posts its own messages, a section of Organization
// settings.

import "./organization_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import type {ChannelInfo} from "../../state/types.ts";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {language_options} from "../language_list.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {announcement_channel_options, digest_weekday_options} from "../realm_settings_data.ts";
import {SettingsCheckbox, SettingsField} from "../settings_controls.tsx";

import type {RealmField} from "./realm_section_shared.tsx";
import {
    NumberSelect,
    RealmSubsection,
    create_realm_field,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

// The channel that one kind of automated message goes to.
function AnnouncementChannelField(props: {
    id: string;
    label: string;
    help_url?: string;
    field: RealmField<number>;
    channels: readonly ChannelInfo[];
    // Offer private channels only.
    private_only?: boolean;
    disabled: boolean;
}): JSX.Element {
    return (
        <SettingsField label={props.label} for_id={props.id} help_url={props.help_url}>
            <SettingsDropdown
                id={props.id}
                value={props.field.value()}
                options={announcement_channel_options(
                    props.channels,
                    props.field.value(),
                    props.private_only === true,
                )}
                disabled={props.disabled}
                on_change={props.field.set}
            />
        </SettingsField>
    );
}

export function AutomatedMessages(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("automated_messages");
    const can_edit = (): boolean => permissions.is_admin();
    const default_language = create_realm_field(pending, "default_language", z.string(), "en");
    const moderation_channel = create_realm_field(
        pending,
        "moderation_request_channel_id",
        z.number(),
        -1,
    );
    const new_channel_announcements = create_realm_field(
        pending,
        "new_stream_announcements_stream_id",
        z.number(),
        -1,
    );
    const signup_announcements = create_realm_field(
        pending,
        "signup_announcements_stream_id",
        z.number(),
        -1,
    );
    const update_announcements = create_realm_field(
        pending,
        "zulip_update_announcements_stream_id",
        z.number(),
        -1,
    );
    const channel_events = create_realm_field(
        pending,
        "send_channel_events_messages",
        z.boolean(),
        false,
    );
    const digest_enabled = create_realm_field(pending, "digest_emails_enabled", z.boolean(), false);
    const digest_weekday = create_realm_field(pending, "digest_weekday", z.number(), 0);
    const send_digest_emails = use_realm_setting("settings_send_digest_emails", z.boolean(), false);
    const channels = createMemo(() => [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
    ]);
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Automated messages and emails"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <SettingsField
                label={$t({
                    defaultMessage: "Language for automated messages and invitation emails",
                })}
                for_id="id_realm_default_language"
                help_url={help_url("configure-organization-language")}
            >
                <SettingsDropdown
                    id="id_realm_default_language"
                    list_class="realm-language-list"
                    value={default_language.value()}
                    options={language_options().map((option) => ({
                        value: option.value,
                        name: option.label,
                    }))}
                    disabled={!can_edit()}
                    on_change={default_language.set}
                />
            </SettingsField>
            <AnnouncementChannelField
                id="id_realm_moderation_request_channel_id"
                label={$t({defaultMessage: "Moderation requests"})}
                field={moderation_channel}
                channels={channels()}
                private_only
                disabled={!can_edit()}
                help_url={help_url("enable-moderation-requests")}
            />
            <AnnouncementChannelField
                id="id_realm_new_stream_announcements_stream_id"
                label={$t({defaultMessage: "New channel announcements"})}
                field={new_channel_announcements}
                channels={channels()}

                disabled={!can_edit()}
            />
            <AnnouncementChannelField
                id="id_realm_signup_announcements_stream_id"
                label={$t({defaultMessage: "New user announcements"})}
                field={signup_announcements}
                channels={channels()}

                disabled={!can_edit()}
            />
            <AnnouncementChannelField
                id="id_realm_zulip_update_announcements_stream_id"
                label={$t({defaultMessage: "Zulip update announcements"})}
                field={update_announcements}
                channels={channels()}

                disabled={!can_edit()}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Send automated messages for channel events"})}
                help_url={help_url("configure-automated-notices#notices-about-channels")}
                checked={channel_events.value()}
                disabled={!can_edit()}
                on_change={channel_events.set}
            />
            <Show when={send_digest_emails()}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Send weekly digest emails to inactive users"})}
                    checked={digest_enabled.value()}
                    disabled={!can_edit()}
                    on_change={digest_enabled.set}
                />
            </Show>
            <Show when={digest_enabled.value()}>
                <NumberSelect
                    id="id_realm_digest_weekday"
                    label={$t({defaultMessage: "Day of the week to send digests"})}
                    field={digest_weekday}
                    options={digest_weekday_options()}
                    disabled={!can_edit()}
                />
            </Show>
        </RealmSubsection>
    );
}
