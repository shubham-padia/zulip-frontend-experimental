// "Preview profile": how others see the user's profile, with the
// fields of the web app's user profile (user_profile.ts,
// Apache-2.0): the avatar and name, role, join date, local time and
// the custom profile fields that have a value.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch} from "solid-js";
import * as z from "zod/mini";

import {$t, intl} from "../../i18n.ts";
import {RenderedText} from "../../rendered_markdown/rendered_text.tsx";
import {use_app} from "../../state/app_context.ts";
import {current_user_role} from "../../state/permissions.ts";
import type {AppState} from "../../state/types.ts";
import {UserPicture} from "../../user_picture/user_picture.tsx";
import {role_name} from "../../user_roles.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {read_setting, read_user_setting} from "../settings_data.ts";

import type {CustomProfileField} from "./account_data.ts";
import {
    PROFILE_FIELD_DATE,
    PROFILE_FIELD_SELECT,
    PROFILE_FIELD_URL,
    PROFILE_FIELD_USER,
    format_date_joined,
    read_custom_profile_fields,
    read_profile_value,
} from "./account_data.ts";
import {parse_choices, parse_user_ids} from "./profile_field_data.ts";

function local_time(time_zone: string): string {
    try {
        return new Intl.DateTimeFormat(intl.locale, {
            timeZone: time_zone,
            hour: "numeric",
            minute: "2-digit",
        }).format(new Date());
    } catch {
        return "";
    }
}

type PreviewField = {name: string; type: number; text: string; html?: string};

// A field's value as text: a choice's name, users' names or a date.
function preview_text(field: CustomProfileField, value: string, users: AppState["users"]): string {
    switch (field.type) {
        case PROFILE_FIELD_SELECT:
            return (
                parse_choices(field.field_data).find((choice) => choice.value === value)?.text ?? ""
            );
        case PROFILE_FIELD_USER:
            return intl.formatList(
                parse_user_ids(value)
                    .map((user_id) => users[user_id]?.full_name)
                    .filter((name) => name !== undefined),
            );
        case PROFILE_FIELD_DATE:
            return format_date_joined(`${value}T00:00`);
        default:
            return value;
    }
}

export function ProfilePreviewDialog(props: {on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const me = (): (typeof state.users)[number] | undefined => state.users[state.current_user_id];
    const avatar_url = (): string =>
        read_setting(state.settings_data, "avatar_url_medium", z.string()) ??
        me()?.avatar_url ??
        `/avatar/${state.current_user_id}/medium`;
    const time_zone = (): string =>
        read_user_setting(state.settings_data, "timezone", z.string()) ?? "";
    const fields = (): PreviewField[] => {
        const result: PreviewField[] = [];
        for (const field of read_custom_profile_fields(state.settings_data)) {
            const value = read_profile_value(state.settings_data, field.id);
            if (value !== undefined && value.value !== "") {
                result.push({
                    name: field.name,
                    type: field.type,
                    text: preview_text(field, value.value, state.users),
                    ...(value.rendered_value !== undefined && {html: value.rendered_value}),
                });
            }
        }
        return result;
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Preview profile"})}
            cancel_label={$t({defaultMessage: "Close"})}
            on_close={props.on_close}
        >
            <div class="profile-preview">
                <div class="profile-preview-header">
                    <UserPicture
                        class="profile-preview-avatar"
                        user_id={state.current_user_id}
                        url={avatar_url()}
                    />
                    <div>
                        <p class="profile-preview-name">{me()?.full_name}</p>
                        <p class="profile-preview-role">{role_name(current_user_role(state))}</p>
                    </div>
                </div>
                <dl class="profile-preview-fields">
                    <div class="profile-preview-field">
                        <dt class="profile-preview-label">{$t({defaultMessage: "Joined"})}</dt>
                        <dd class="profile-preview-value">
                            {format_date_joined(
                                read_setting(state.settings_data, "date_joined", z.string()),
                            )}
                        </dd>
                    </div>
                    <Show when={time_zone() !== ""}>
                        <div class="profile-preview-field">
                            <dt class="profile-preview-label">
                                {$t({defaultMessage: "Local time"})}
                            </dt>
                            <dd class="profile-preview-value">{local_time(time_zone())}</dd>
                        </div>
                    </Show>
                    <For each={fields()}>
                        {(field) => (
                            <div class="profile-preview-field">
                                <dt class="profile-preview-label">{field.name}</dt>
                                <Switch
                                    fallback={<dd class="profile-preview-value">{field.text}</dd>}
                                >
                                    <Match when={field.html}>
                                        {(html) => (
                                            <dd class="profile-preview-value">
                                                <RenderedText
                                                    class="profile-preview-text"
                                                    html={html()}
                                                />
                                            </dd>
                                        )}
                                    </Match>
                                    <Match
                                        when={
                                            field.type === PROFILE_FIELD_URL &&
                                            /^https?:\/\//i.test(field.text)
                                        }
                                    >
                                        <dd class="profile-preview-value">
                                            <a
                                                href={field.text}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {field.text}
                                            </a>
                                        </dd>
                                    </Match>
                                </Switch>
                            </div>
                        )}
                    </For>
                </dl>
            </div>
        </SettingsDialog>
    );
}
