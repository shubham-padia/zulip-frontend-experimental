// The "Call settings" of organization permissions, as zulip/zulip's
// organization_permissions_admin.hbs and settings_org.ts
// (Apache-2.0): the call provider, for Jitsi its server, and who may
// create calls.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {create_picker_texts} from "../controls/picker_texts.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {realm_group_setting_labels as labels} from "../realm_group_setting_labels.ts";
import type {JitsiServerInput} from "../realm_settings_data.ts";
import {
    jitsi_server_input,
    jitsi_server_param,
    named_id_options,
    named_options_schema,
} from "../realm_settings_data.ts";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings_controls.tsx";

import {
    GroupSettingField,
    NumberSelect,
    RealmSubsection,
    create_group_field,
    create_input_field,
    create_realm_field,
    group_setting_param,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

const jitsi_input_schema = z.object({
    choice: z.enum(["server_default", "custom"]),
    custom: z.string(),
});

export function CallSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("calls");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_admin();
    const video_provider = create_realm_field(pending, "video_chat_provider", z.number(), 0);
    const providers = use_realm_setting(
        "realm_available_video_chat_providers",
        named_options_schema,
        {},
    );
    const jitsi_id = (): number | undefined => providers()["jitsi_meet"]?.id;
    const jitsi_server_url = use_realm_setting(
        "realm_jitsi_server_url",
        z.nullable(z.string()),
        null,
    );
    const server_jitsi_url = use_realm_setting(
        "server_jitsi_server_url",
        z.nullable(z.string()),
        null,
    );
    const jitsi = create_input_field(
        pending,
        "jitsi_server_url",
        jitsi_server_url,
        jitsi_server_input,
        jitsi_input_schema,
    );
    const calls_group = create_group_field(pending, "can_create_calls_group");
    const calls_enabled = (): boolean => video_provider.value() !== providers()["disabled"]?.id;
    const shows_jitsi = (): boolean => video_provider.value() === jitsi_id();
    const jitsi_invalid = (): boolean =>
        shows_jitsi() && jitsi_server_param(jitsi.input()) === undefined;

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Call settings"})}
            help_url={help_url("configure-call-provider")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() =>
                jitsi_invalid()
                    ? $t({defaultMessage: "Cannot save invalid Jitsi server URL."})
                    : texts.any()
            }
            build_request={() =>
                request_from_changes(pending, {
                    can_create_calls_group: () => ({
                        can_create_calls_group: group_setting_param(calls_group),
                    }),
                    jitsi_server_url() {
                        const param = jitsi_server_param(jitsi.input());
                        const unchanged =
                            JSON.stringify(jitsi.input()) === JSON.stringify(jitsi.server_input());
                        return param === undefined || unchanged ? {} : {jitsi_server_url: param};
                    },
                })
            }
        >
            <NumberSelect
                id="id_realm_video_chat_provider"
                label={$t({defaultMessage: "Call provider"})}
                field={video_provider}
                options={named_id_options(providers())}
                disabled={!can_edit()}
            />
            <Show when={shows_jitsi()}>
                <JitsiServerField
                    input={jitsi.input()}
                    on_change={jitsi.set}
                    server_url={server_jitsi_url()}
                    help_url={help_url(
                        "configure-call-provider#use-a-self-hosted-instance-of-jitsi-meet",
                    )}
                    invalid={jitsi_invalid()}
                    disabled={!can_edit()}
                />
            </Show>
            <GroupSettingField
                name="can_create_calls_group"
                label={labels.can_create_calls_group()}
                label_text={labels.can_create_calls_group()}
                field={calls_group}
                can_edit={can_edit() && calls_enabled()}
                on_text_change={texts.on_text_change("can_create_calls_group")}
            />
        </RealmSubsection>
    );
}

// "Jitsi server URL": the server's default, or a custom URL typed
// below the select.
function JitsiServerField(props: {
    input: JitsiServerInput;
    on_change: (input: JitsiServerInput) => void;
    server_url: string | null;
    help_url: string;
    invalid: boolean;
    disabled: boolean;
}): JSX.Element {
    return (
        <div class="realm-dependent-field">
            <SettingsField
                label={$t({defaultMessage: "Jitsi server URL"})}
                for_id="id_realm_jitsi_server_url"
                help_url={props.help_url}
            >
                <SettingsSelect
                    id="id_realm_jitsi_server_url"
                    value={props.input.choice}
                    options={[
                        {
                            value: "server_default",
                            label:
                                props.server_url === null
                                    ? $t({defaultMessage: "Disabled"})
                                    : $t(
                                          {defaultMessage: "{server_jitsi_server_url} (default)"},
                                          {server_jitsi_server_url: props.server_url},
                                      ),
                        },
                        {value: "custom", label: $t({defaultMessage: "Custom URL"})},
                    ]}
                    disabled={props.disabled}
                    on_change={(choice) => {
                        props.on_change({
                            ...props.input,
                            choice: choice === "custom" ? "custom" : "server_default",
                        });
                    }}
                />
            </SettingsField>
            <Show when={props.input.choice === "custom"}>
                <SettingsField
                    label={$t({defaultMessage: "URL"})}
                    for_id="id_realm_jitsi_server_url_custom_input"
                >
                    <SettingsTextInput
                        id="id_realm_jitsi_server_url_custom_input"
                        class={props.invalid ? "realm-input-invalid" : ""}
                        type="url"
                        value={props.input.custom}
                        maxlength={200}
                        disabled={props.disabled}
                        on_input={(custom) => {
                            props.on_change({...props.input, custom});
                        }}
                    />
                </SettingsField>
            </Show>
        </div>
    );
}
