// The defaults and messages for new users, a section of
// Organization settings.

import "./organization_settings.css";
import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createSignal, flush, onSettled} from "solid-js";
import * as z from "zod/mini";

import {TextArea, text_area_formats} from "../../controls/text_area.tsx";
import {$t} from "../../i18n.ts";
import {narrow_near_hash} from "../../narrow_url.ts";
import {find_welcome_bot} from "../../people.ts";
import {use_app} from "../../state/app_context.ts";
import {make_narrow_url_context} from "../../state/narrow_url_context.ts";
import type {AppState} from "../../state/types.ts";
import {send_test_welcome_bot_message} from "../api/realm.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {error_message} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsRadioList,
} from "../settings_controls.tsx";

import {
    RealmSubsection,
    create_input_field,
    create_realm_field,
    request_from_changes,
    use_help_url,
    use_realm_permissions,
} from "./realm_section_shared.tsx";

// Four of the avatars that new users get.
function DefaultAvatars(props: {name: "jdenticon" | "gravatar"}): JSX.Element {
    return (
        <span class="realm-default-avatars">
            <For each={[1, 2, 3, 4]}>
                {(number) => (
                    <img
                        class="realm-default-avatar"
                        src={`/static/images/${props.name}-${number}.png`}
                        alt=""
                    />
                )}
            </For>
        </span>
    );
}

// A welcome message that was not saved when the settings closed, which
// shows again when they open, as in the web app.
const unsaved_welcome_texts = new WeakMap<AppState, string>();

export function OnboardingSettings(): JSX.Element {
    const {state, account} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("onboarding");
    const can_edit = (): boolean => permissions.is_admin();
    const avatar_source = create_realm_field(pending, "default_avatar_source", z.string(), "J");
    const custom_text = create_realm_field(pending, "welcome_message_custom_text", z.string(), "");
    const welcome_emails = create_realm_field(pending, "send_welcome_emails", z.boolean(), true);
    // Whether to send a custom message is not a setting of its own: an
    // empty text sends none.
    const custom_text_enabled = create_input_field(
        pending,
        "enable_welcome_message_custom_text",
        custom_text.server,
        (text) => text.length > 0,
        z.boolean(),
    );
    onSettled(() => {
        const unsaved = unsaved_welcome_texts.get(state);
        if (unsaved !== undefined && !pending.has_changes()) {
            custom_text_enabled.set(true);
            custom_text.set(unsaved);
        }
    });
    createEffect(
        () => (custom_text.value() === custom_text.server() ? "" : custom_text.value().trim()),
        (unsaved) => {
            if (unsaved === "") {
                unsaved_welcome_texts.delete(state);
            } else {
                unsaved_welcome_texts.set(state, unsaved);
            }
        },
        {defer: true},
    );
    let custom_text_field: HTMLTextAreaElement | undefined;
    const [test_result, set_test_result] = createSignal<
        {kind: "sent"; message_id: number} | {kind: "error"; text: string}
    >();
    const welcome_bot_id = (): number | undefined => find_welcome_bot(state)?.user_id;
    const test_error = (): string | undefined => {
        const result = test_result();
        return result?.kind === "error" ? result.text : undefined;
    };
    const test_message_hash = (): string | undefined => {
        const result = test_result();
        const bot_id = welcome_bot_id();
        return result?.kind === "sent" && bot_id !== undefined
            ? narrow_near_hash(
                  {kind: "dm", user_ids: [bot_id]},
                  result.message_id,
                  make_narrow_url_context(state),
              )
            : undefined;
    };

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Onboarding"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() =>
                request_from_changes(pending, {
                    enable_welcome_message_custom_text: () => ({}),
                })
            }
        >
            <SettingsField
                label={$t({defaultMessage: "Default profile pictures for new users"})}
                help_url={help_url("configure-default-profile-pictures")}
            >
                <SettingsRadioList
                    label={$t({defaultMessage: "Default profile pictures for new users"})}
                    value={avatar_source.value()}
                    options={[
                        {
                            value: "J",
                            label: $t({defaultMessage: "Default"}),
                            extra: <DefaultAvatars name="jdenticon" />,
                        },
                        {
                            value: "G",
                            label: $t({defaultMessage: "Gravatar"}),
                            extra: <DefaultAvatars name="gravatar" />,
                        },
                    ]}
                    disabled={!can_edit()}
                    on_change={avatar_source.set}
                />
            </SettingsField>
            <SettingsCheckbox
                label={$t({defaultMessage: "Send a custom Welcome Bot message to new users"})}
                checked={custom_text_enabled.input()}
                disabled={!can_edit()}
                on_change={(checked) => {
                    custom_text_enabled.set(checked);
                    if (!checked) {
                        custom_text.set("");
                        return;
                    }
                    flush();
                    custom_text_field?.focus();
                }}
            />
            <Show when={custom_text_enabled.input()}>
                <SettingsField
                    class="realm-welcome-message"
                    label={$t({defaultMessage: "Message text"})}
                    for_id="id_realm_welcome_message_custom_text"
                >
                    <TextArea
                        formats={text_area_formats}
                        ref={(element) => {
                            custom_text_field = element;
                        }}
                        id="id_realm_welcome_message_custom_text"
                        class="realm-welcome-message-input"
                        value={custom_text.value()}
                        maxlength={8000}
                        rows={2}
                        max_rows={5}
                        disabled={!can_edit()}
                        on_input={(text) => {
                            custom_text.set(text);
                            set_test_result(undefined);
                        }}
                    />
                    <div class="realm-welcome-message-buttons">
                        <span
                            data-tooltip={
                                custom_text.value().trim() === ""
                                    ? $t({defaultMessage: "Welcome Bot message text is required."})
                                    : undefined
                            }
                        >
                            <SettingsButton
                                variant="neutral"
                                size="compact"
                                disabled={!can_edit() || custom_text.value().trim() === ""}
                                on_click={() => {
                                    void (async () => {
                                        try {
                                            const message_id = await send_test_welcome_bot_message(
                                                account,
                                                custom_text.value().trim(),
                                            );
                                            set_test_result({kind: "sent", message_id});
                                        } catch (error) {
                                            set_test_result({
                                                kind: "error",
                                                text: error_message(error),
                                            });
                                        }
                                    })();
                                }}
                            >
                                {$t({defaultMessage: "Send me a test message"})}
                            </SettingsButton>
                        </span>
                        <Show when={test_error()}>
                            {(text) => (
                                <span class="realm-welcome-message-error" data-tooltip={text()}>
                                    {$t({defaultMessage: "Error sending message"})}
                                </span>
                            )}
                        </Show>
                        <Show when={test_message_hash()}>
                            {(href) => (
                                <a
                                    class="text-link text-link-alone realm-welcome-message-view"
                                    href={href()}
                                >
                                    {$t({defaultMessage: "View message"})}
                                </a>
                            )}
                        </Show>
                    </div>
                </SettingsField>
            </Show>
            <SettingsCheckbox
                label={$t({defaultMessage: "Send emails introducing Zulip to new users"})}
                checked={welcome_emails.value()}
                disabled={!can_edit()}
                on_change={welcome_emails.set}
            />
        </RealmSubsection>
    );
}
