// The avatar picker of the bot forms, as build_widget() in
// zulip/zulip's web/src/upload_widget.ts (Apache-2.0).

import "../sections/personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, onCleanup} from "solid-js";

import {$t} from "../../i18n.ts";
import {UploadIcon} from "../../icons.tsx";
import {UserPicture} from "../../user_picture/user_picture.tsx";
import {SettingsButton} from "../settings_controls.tsx";

import {DEFAULT_MAX_IMAGE_SIZE_MIB, SUPPORTED_IMAGE_TYPES, image_file_error} from "./image_file.ts";

// A file input behind an upload button, which gives way to the chosen
// image, its name and a button to clear it.
export function AvatarPicker(props: {
    file: File | undefined;
    on_change: (file: File | undefined) => void;
    upload_label: string;
    // The bot whose picture shows until another is chosen.
    bot_user_id?: number;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const preview = createMemo(() => {
        const file = props.file;
        if (file === undefined) {
            return undefined;
        }
        const url = URL.createObjectURL(file);
        onCleanup(() => {
            URL.revokeObjectURL(url);
        });
        return url;
    });
    return (
        <div class="settings-avatar-picker">
            <Show
                when={preview()}
                fallback={
                    <Show when={props.bot_user_id}>
                        {(user_id) => (
                            <UserPicture class="settings-avatar-picker-image" user_id={user_id()} />
                        )}
                    </Show>
                }
            >
                {(url) => <img class="settings-avatar-picker-image" src={url()} alt="" />}
            </Show>
            <input
                ref={(element) => {
                    input = element;
                }}
                type="file"
                class="settings-avatar-picker-input"
                accept={SUPPORTED_IMAGE_TYPES.join(",")}
                aria-label={props.upload_label}
                onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    // So that the same file can be chosen again.
                    event.currentTarget.value = "";
                    if (file === undefined) {
                        return;
                    }
                    const file_error = image_file_error(file, DEFAULT_MAX_IMAGE_SIZE_MIB);
                    set_error(file_error);
                    if (file_error === undefined) {
                        props.on_change(file);
                    }
                }}
            />
            <Show
                when={props.file}
                fallback={
                    <SettingsButton
                        variant="neutral"
                        icon={<UploadIcon class="settings-button-icon" />}
                        on_click={() => {
                            input?.click();
                        }}
                    >
                        {props.upload_label}
                    </SettingsButton>
                }
            >
                {(file) => (
                    <>
                        <span dir="auto" class="settings-avatar-picker-file-name">
                            {file().name}
                        </span>
                        <SettingsButton
                            variant="danger"
                            on_click={() => {
                                props.on_change(undefined);
                            }}
                        >
                            {$t({defaultMessage: "Clear avatar"})}
                        </SettingsButton>
                    </>
                )}
            </Show>
            <Show when={error()}>
                {(message) => (
                    <p class="settings-avatar-picker-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
        </div>
    );
}
