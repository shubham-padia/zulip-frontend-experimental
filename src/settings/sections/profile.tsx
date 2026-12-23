// Personal settings / Profile: the user's name, time zone, custom
// profile fields and avatar, as zulip/zulip's profile_settings.hbs,
// settings_account.ts and custom_profile_fields_ui.ts (Apache-2.0).
// Each change is saved at once.

import "./profile.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {CloseIcon, ExternalLinkIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {current_user_role} from "../../state/permissions.ts";
import {role_name} from "../../user_roles.ts";
import {
    clear_profile_field,
    delete_avatar,
    update_profile_field,
    update_user_settings,
    upload_avatar,
} from "../api/account.ts";
import {ImageUploadWidget} from "../controls/image_upload_widget.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {SettingsUserPillInput} from "../controls/settings_user_pill_input.tsx";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
    SettingsTextarea,
} from "../settings_controls.tsx";
import {read_setting, read_user_setting} from "../settings_data.ts";

import type {CustomProfileField} from "./account_data.ts";
import {
    PROFILE_FIELD_DATE,
    PROFILE_FIELD_PARAGRAPH,
    PROFILE_FIELD_PRONOUNS,
    PROFILE_FIELD_SELECT,
    PROFILE_FIELD_URL,
    PROFILE_FIELD_USER,
    can_change_avatar,
    can_change_name,
    can_edit_profile_field,
    format_date_joined,
    read_custom_profile_fields,
    read_profile_value,
    time_zone_options,
} from "./account_data.ts";
import {parse_choices, parse_user_ids} from "./profile_field_data.ts";
import {ProfilePreviewDialog} from "./profile_preview_dialog.tsx";

// As the web app's people.MAX_USER_NAME_LENGTH.
const MAX_USER_NAME_LENGTH = 100;

// A one-line field, saved once the user leaves it.
function ProfileTextInput(props: {
    id: string;
    type: "text" | "url";
    value: string;
    maxlength: number;
    disabled: boolean;
    // The id of a datalist of suggestions.
    list?: string;
    on_change: (value: string) => void;
}): JSX.Element {
    return (
        <input
            id={props.id}
            type={props.type}
            class="field-input settings-text-input"
            value={props.value}
            maxlength={props.maxlength}
            disabled={props.disabled}
            list={props.list}
            onChange={(event) => {
                props.on_change(event.currentTarget.value);
            }}
        />
    );
}

function ProfileFieldInput(props: {
    field: CustomProfileField;
    save: (value: string | number[] | undefined) => Promise<void>;
}): JSX.Element {
    const {state} = use_app();
    const save_status = create_save_status();
    const save = (value: string | number[] | undefined): void => {
        void save_status.run(async () => props.save(value));
    };
    const id = createUniqueId();
    // Memos, as a field takes its value again, over what the user is
    // typing, whenever one of its properties is set.
    const value = createMemo(
        () => read_profile_value(state.settings_data, props.field.id)?.value ?? "",
    );
    const editable = createMemo(() => can_edit_profile_field(state, props.field));
    const save_text = (text: string): void => {
        save(text === "" ? undefined : text);
    };
    const is_empty_required = (): boolean => props.field.required && value() === "";

    return (
        <SettingsField
            label={props.field.name}
            for_id={id}
            {...(props.field.hint !== "" && {description: props.field.hint})}
            label_tooltip={
                props.field.required
                    ? $t({defaultMessage: "This profile field is required."})
                    : undefined
            }
            label_extra={<SaveStatusIndicator status={save_status.status()} />}
            class={
                is_empty_required()
                    ? "profile-custom-field profile-custom-field-empty-required"
                    : "profile-custom-field"
            }
        >
            <div
                data-tooltip={
                    editable()
                        ? undefined
                        : $t({
                              defaultMessage:
                                  "You are not allowed to change this field. Contact an administrator to update it.",
                          })
                }
            >
                <Switch
                    fallback={
                        <ProfileTextInput
                            id={id}
                            type="text"
                            value={value()}
                            maxlength={50}
                            disabled={!editable()}
                            on_change={save_text}
                        />
                    }
                >
                    <Match when={props.field.type === PROFILE_FIELD_PARAGRAPH}>
                        <SettingsTextarea
                            id={id}
                            value={value()}
                            maxlength={500}
                            disabled={!editable()}
                            on_input={() => undefined}
                            on_change={save_text}
                        />
                    </Match>
                    <Match when={props.field.type === PROFILE_FIELD_SELECT}>
                        <SettingsSelect
                            id={id}
                            value={value()}
                            options={[
                                {value: "", label: ""},
                                ...parse_choices(props.field.field_data).map((choice) => ({
                                    value: choice.value,
                                    label: choice.text,
                                })),
                            ]}
                            disabled={!editable()}
                            on_change={save_text}
                        />
                    </Match>
                    <Match when={props.field.type === PROFILE_FIELD_DATE}>
                        <span
                            class="profile-date-field"
                            // As the browser lays out the date itself.
                            dir="ltr"
                        >
                            <input
                                id={id}
                                type="date"
                                class="field-input settings-text-input profile-date-input"
                                value={value()}
                                disabled={!editable()}
                                onChange={(event) => {
                                    save_text(event.currentTarget.value);
                                }}
                            />
                            <Show when={editable() && value() !== ""}>
                                <IconButton
                                    class="profile-date-clear"
                                    label={$t({defaultMessage: "Clear date"})}
                                    tooltip={false}
                                    icon={CloseIcon}
                                    size="small"
                                    onClick={() => {
                                        save(undefined);
                                    }}
                                />
                            </Show>
                        </span>
                    </Match>
                    <Match when={props.field.type === PROFILE_FIELD_URL}>
                        <ProfileTextInput
                            id={id}
                            type="url"
                            value={value()}
                            maxlength={2048}
                            disabled={!editable()}
                            on_change={save_text}
                        />
                    </Match>
                    <Match when={props.field.type === PROFILE_FIELD_USER}>
                        <SettingsUserPillInput
                            id={id}
                            label={props.field.name}
                            user_ids={parse_user_ids(value())}
                            disabled={!editable()}
                            on_change={(user_ids) => {
                                save(user_ids.length === 0 ? undefined : user_ids);
                            }}
                        />
                    </Match>
                    <Match when={props.field.type === PROFILE_FIELD_PRONOUNS}>
                        <ProfileTextInput
                            id={id}
                            type="text"
                            value={value()}
                            maxlength={50}
                            disabled={!editable()}
                            list={`${id}-pronouns`}
                            on_change={save_text}
                        />
                        <datalist id={`${id}-pronouns`}>
                            <option value={$t({defaultMessage: "he/him"})} />
                            <option value={$t({defaultMessage: "she/her"})} />
                            <option value={$t({defaultMessage: "they/them"})} />
                        </datalist>
                    </Match>
                </Switch>
            </div>
        </SettingsField>
    );
}

export function ProfileSection(): JSX.Element {
    const {state, account} = use_app();
    const name_status = create_save_status();
    const time_zone_status = create_save_status();
    const [confirm_delete, set_confirm_delete] = createSignal(false);
    const [deleting, set_deleting] = createSignal(false);
    const [previewing, set_previewing] = createSignal(false);
    const name_id = createUniqueId();
    const time_zone_id = createUniqueId();

    const data = (): Record<string, unknown> => state.settings_data;
    const me = (): (typeof state.users)[number] | undefined => state.users[state.current_user_id];
    const full_name = (): string => me()?.full_name ?? "";
    const time_zone = (): string => read_user_setting(data(), "timezone", z.string()) ?? "";
    // The filter also matches a zone's name with spaces for its
    // underscores, such as "new york".
    const time_zones = createMemo(() =>
        time_zone_options(time_zone(), new Date()).map((option) => ({
            value: option.value,
            name: option.label,
            aliases: [option.label.replaceAll("_", " ")],
        })),
    );
    const avatar_source = (): string => read_setting(data(), "avatar_source", z.string()) ?? "";
    const avatar_url = (): string =>
        read_setting(data(), "avatar_url_medium", z.string()) ??
        me()?.avatar_url ??
        `/avatar/${state.current_user_id}/medium`;
    const fields = createMemo(() => read_custom_profile_fields(data()));

    const save_time_zone = (params: Record<string, string | boolean>): void => {
        void time_zone_status.run(async () => {
            await update_user_settings(account, params);
        });
    };

    return (
        <div class="profile-settings">
            <div class="profile-main-panel">
                <SettingsSubsection>
                    <SettingsField
                        label={$t({defaultMessage: "Name"})}
                        for_id={name_id}
                        label_extra={<SaveStatusIndicator status={name_status.status()} />}
                        description={$t({
                            defaultMessage: "How your account is displayed in Zulip.",
                        })}
                    >
                        <span
                            class="profile-name-container"
                            data-tooltip={
                                can_change_name(state)
                                    ? undefined
                                    : $t({
                                          defaultMessage:
                                              "Name changes are disabled in this organization. Contact an administrator to change your name.",
                                      })
                            }
                        >
                            <SettingsTextInput
                                id={name_id}
                                value={full_name()}
                                maxlength={MAX_USER_NAME_LENGTH}
                                disabled={!can_change_name(state)}
                                on_input={() => undefined}
                                on_change={(value) => {
                                    void name_status.run(async () => {
                                        await update_user_settings(account, {full_name: value});
                                    });
                                }}
                            />
                        </span>
                    </SettingsField>
                    <SettingsField
                        label={$t({defaultMessage: "Time zone"})}
                        for_id={time_zone_id}
                        label_extra={<SaveStatusIndicator status={time_zone_status.status()} />}
                    >
                        <SettingsDropdown
                            id={time_zone_id}
                            value={time_zone()}
                            options={time_zones()}
                            search_placeholder={$t({defaultMessage: "Your time zone"})}
                            text_if_value_not_in_options={$t({
                                defaultMessage: "Select a time zone",
                            })}
                            on_change={(value) => {
                                save_time_zone({timezone: value});
                            }}
                        />
                    </SettingsField>
                    <SettingsCheckbox
                        saves_at_once
                        class="profile-time-zone-offer"
                        label={$t({defaultMessage: "Offer to update to my computer's time zone"})}
                        checked={
                            read_user_setting(data(), "web_suggest_update_timezone", z.boolean()) ??
                            false
                        }
                        on_change={(checked) => {
                            save_time_zone({web_suggest_update_timezone: checked});
                        }}
                    />
                    <For each={fields()} keyed={(field) => field.id}>
                        {(field) => (
                            <ProfileFieldInput
                                field={field()}
                                save={async (value) => {
                                    await (value === undefined
                                        ? clear_profile_field(account, field().id)
                                        : update_profile_field(account, field().id, value));
                                }}
                            />
                        )}
                    </For>
                </SettingsSubsection>
            </div>
            <aside class="profile-side-panel">
                <ImageUploadWidget
                    class="profile-avatar"
                    image_url={avatar_url()}
                    user_id={state.current_user_id}
                    editable={can_change_avatar(state)}
                    upload_text={$t({defaultMessage: "Upload new profile picture"})}
                    delete_text={$t({defaultMessage: "Delete profile picture"})}
                    disabled_text={$t({
                        defaultMessage: "Avatar changes are disabled in this organization.",
                    })}
                    can_delete={avatar_source() === "U"}
                    max_size_mib={read_setting(data(), "max_avatar_file_size_mib", z.number()) ?? 5}
                    crop_target="user_avatar"
                    busy={deleting()}
                    on_upload={async (file) => upload_avatar(account, file)}
                    on_delete={() => {
                        set_confirm_delete(true);
                    }}
                />
                {/* Beside the picture, on a phone. */}
                <p class="profile-side-name">{state.users[state.current_user_id]?.full_name}</p>
                <Show when={avatar_source() === "G"}>
                    <a
                        class="profile-avatar-source"
                        href="https://en.gravatar.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {$t({defaultMessage: "Avatar from Gravatar"})}
                    </a>
                </Show>
                <dl class="profile-details">
                    <div class="profile-detail">
                        <dt class="profile-detail-title">{$t({defaultMessage: "Role:"})}</dt>
                        <dd class="profile-detail-value">{role_name(current_user_role(state))}</dd>
                    </div>
                    <div class="profile-detail">
                        <dt class="profile-detail-title">{$t({defaultMessage: "Joined:"})}</dt>
                        <dd class="profile-detail-value">
                            {format_date_joined(read_setting(data(), "date_joined", z.string()))}
                        </dd>
                    </div>
                </dl>
                <SettingsButton
                    variant="quiet"
                    class="profile-preview-button"
                    icon={<ExternalLinkIcon class="profile-preview-icon" />}
                    on_click={() => {
                        set_previewing(true);
                    }}
                >
                    {$t({defaultMessage: "Preview profile"})}
                </SettingsButton>
            </aside>
            <Show when={confirm_delete()}>
                <SettingsDialog
                    title={$t({defaultMessage: "Delete profile picture"})}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    submit_variant="danger"
                    on_submit={async () => {
                        set_deleting(true);
                        try {
                            await delete_avatar(account);
                        } finally {
                            set_deleting(false);
                        }
                    }}
                    on_close={() => {
                        set_confirm_delete(false);
                    }}
                >
                    <p class="settings-dialog-text">
                        {$t({
                            defaultMessage: "Are you sure you want to delete your profile picture?",
                        })}
                    </p>
                </SettingsDialog>
            </Show>
            <Show when={previewing()}>
                <ProfilePreviewDialog
                    on_close={() => {
                        set_previewing(false);
                    }}
                />
            </Show>
        </div>
    );
}
