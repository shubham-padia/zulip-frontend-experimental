// The dialog that adds a custom emoji, as zulip/zulip's
// web/templates/settings/add_emoji.hbs (Apache-2.0).

import "./org_lists.css";
import "./emoji_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {ImageIcon, UploadIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {upload_custom_emoji} from "../api/custom_emoji.ts";
import {DialogTextField} from "../controls/dialog_text_field.tsx";
import {create_file_url} from "../controls/file_url.ts";
import {
    DEFAULT_MAX_IMAGE_SIZE_MIB,
    SUPPORTED_IMAGE_TYPES,
    image_file_error,
} from "../controls/image_file.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsButton} from "../settings_controls.tsx";

// Spaces become underscores, as the server stores names.
export function stored_emoji_name(name: string): string {
    return name.trim().replaceAll(" ", "_");
}

export function AddEmojiDialog(props: {
    is_default_emoji: (name: string) => boolean;
    on_override: (name: string, file: File) => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [name, set_name] = createSignal("");
    const [file, set_file] = createSignal<File | undefined>(undefined);
    const [file_error, set_file_error] = createSignal<string | undefined>(undefined);
    const preview_url = create_file_url(file);
    let file_input: HTMLInputElement | undefined;
    let override: {name: string; file: File} | undefined;

    const choose_file = (chosen: File | undefined): void => {
        set_file_error(undefined);
        if (chosen === undefined) {
            return;
        }
        const error = image_file_error(chosen, DEFAULT_MAX_IMAGE_SIZE_MIB);
        if (error !== undefined) {
            set_file_error(error);
            return;
        }
        set_file(chosen);
    };

    const submit = async (): Promise<void> => {
        const chosen = file();
        const emoji_name = name();
        if (emoji_name.trim() === "") {
            throw new UserError($t({defaultMessage: "Failed: Emoji name is required."}));
        }
        const stored = stored_emoji_name(emoji_name);
        if (
            Object.values(state.realm_emoji).some(
                (emoji) => emoji.name === stored && !emoji.deactivated,
            )
        ) {
            throw new UserError(
                $t({defaultMessage: "Failed: A custom emoji with this name already exists."}),
            );
        }
        if (chosen === undefined) {
            return;
        }
        if (props.is_default_emoji(stored)) {
            if (!is_organization_admin(state)) {
                throw new UserError(
                    $t({
                        defaultMessage:
                            "Failed: There is a default emoji with this name. Only administrators can override default emoji.",
                    }),
                );
            }
            override = {name: emoji_name, file: chosen};
            return;
        }
        await upload_custom_emoji(account, emoji_name, chosen);
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new emoji"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_disabled={name() === "" || file() === undefined}
            on_submit={submit}
            on_close={() => {
                if (override === undefined) {
                    props.on_close();
                } else {
                    props.on_override(override.name, override.file);
                }
            }}
        >
            <div class="emoji-upload">
                <input
                    ref={(element) => {
                        file_input = element;
                    }}
                    type="file"
                    class="emoji-upload-file-input"
                    accept={SUPPORTED_IMAGE_TYPES.join(",")}
                    aria-label={$t({defaultMessage: "Upload image or GIF"})}
                    onChange={(event) => {
                        choose_file(event.currentTarget.files?.[0]);
                        event.currentTarget.value = "";
                    }}
                />
                <div class="emoji-upload-preview" aria-hidden="true">
                    <Show
                        when={preview_url()}
                        fallback={<ImageIcon class="emoji-upload-placeholder" />}
                    >
                        {(url) => <img class="emoji-upload-preview-image" src={url()} alt="" />}
                    </Show>
                </div>
                <div class="emoji-upload-controls">
                    <div class="emoji-upload-buttons">
                        <SettingsButton
                            variant="quiet"
                            icon={<UploadIcon class="org-list-button-icon" />}
                            on_click={() => {
                                file_input?.click();
                            }}
                        >
                            {$t({defaultMessage: "Upload image or GIF"})}
                        </SettingsButton>
                        <Show when={file()}>
                            <SettingsButton
                                variant="danger"
                                on_click={() => {
                                    set_file(undefined);
                                }}
                            >
                                {$t({defaultMessage: "Clear image"})}
                            </SettingsButton>
                        </Show>
                    </div>
                    <Show when={file()}>
                        {(chosen) => (
                            <span dir="auto" class="emoji-upload-file-name">
                                {chosen().name}
                            </span>
                        )}
                    </Show>
                    <Show when={file_error()}>
                        {(message) => (
                            <span class="emoji-upload-error" role="alert">
                                {message()}
                            </span>
                        )}
                    </Show>
                </div>
            </div>
            <DialogTextField
                id="emoji-name-input"
                label={$t({defaultMessage: "Emoji name"})}
                value={name()}
                placeholder={$t({defaultMessage: "leafy green vegetable"})}
                on_input={set_name}
            />
        </SettingsDialog>
    );
}
