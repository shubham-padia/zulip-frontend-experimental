// The window to choose a profile picture, cut a square out of it and
// delete it. Most pictures fail when they are small, so it shows the
// picture beside a message, in the sidebar and on the user's card
// before it is saved.

import "./profile_picture_dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, onSettled, untrack} from "solid-js";
import * as z from "zod/mini";

import {Spinner} from "../../controls/spinner.tsx";
import {$t} from "../../i18n.ts";
import {CircleAlertIcon, ImageIcon} from "../../icons.tsx";
import {format_message_time} from "../../message_feed/time_format.ts";
import {use_app} from "../../state/app_context.ts";
import {current_user_role} from "../../state/permissions.ts";
import {UserPicture} from "../../user_picture/user_picture.tsx";
import {role_name} from "../../user_roles.ts";
import {delete_avatar, upload_avatar} from "../api/account.ts";
import {ImageCropArea, cropped_file} from "../controls/image_crop_area.tsx";
import {create_image_crop} from "../controls/image_crop_dialog.tsx";
import type {CroppedImageStyle} from "../controls/image_crop_target.ts";
import type {ImageCropper} from "../controls/image_cropper.ts";
import {
    DEFAULT_MAX_IMAGE_SIZE_MIB,
    SUPPORTED_IMAGE_TYPES,
    image_file_error,
    unsupported_image_text,
} from "../controls/image_file.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsButton} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

function DeletePictureDialog(props: {on_close: () => void}): JSX.Element {
    const {account} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Delete profile picture"})}
            submit_label={$t({defaultMessage: "Delete"})}
            submit_variant="danger"
            on_submit={async () => delete_avatar(account)}
            on_close={props.on_close}
        >
            <p class="settings-dialog-text">
                {$t({defaultMessage: "Are you sure you want to delete your profile picture?"})}
            </p>
        </SettingsDialog>
    );
}

// The three places where others see the picture. Its class sets the
// size of each.
function PicturePlaces(props: {picture: (size_class: string) => JSX.Element}): JSX.Element {
    const {state} = use_app();
    const opened_at = Date.now() / 1000;
    const name = (): string => state.users[state.current_user_id]?.full_name ?? "";
    return (
        <div class="picture-places">
            <div class="picture-place">
                <div class="picture-place-title">{$t({defaultMessage: "Beside a message"})}</div>
                <div class="picture-place-message">
                    {props.picture("picture-place-message-picture")}
                    <div class="picture-place-text">
                        <div class="picture-place-message-heading">
                            <span dir="auto" class="picture-place-name">
                                {name()}
                            </span>
                            <span class="picture-place-time">
                                {format_message_time(
                                    opened_at,
                                    state.user_settings.twenty_four_hour_time,
                                )}
                            </span>
                        </div>
                        <div>{$t({defaultMessage: "Good morning! How is it going?"})}</div>
                    </div>
                </div>
            </div>
            <div class="picture-place">
                <div class="picture-place-title">{$t({defaultMessage: "In the sidebar"})}</div>
                <div class="picture-place-sidebar">
                    {props.picture("picture-place-sidebar-picture")}
                    <span dir="auto" class="picture-place-name">
                        {name()}
                    </span>
                </div>
            </div>
            <div class="picture-place picture-place-on-card">
                <div class="picture-place-title">{$t({defaultMessage: "On your card"})}</div>
                <div class="picture-place-card">
                    {props.picture("picture-place-card-picture")}
                    <div class="picture-place-text">
                        <div dir="auto" class="picture-place-name">
                            {name()}
                        </div>
                        <div class="picture-place-role">{role_name(current_user_role(state))}</div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function ProfilePictureDialog(props: {
    // The picture in its medium size.
    image_url: string;
    // To start with, such as one that was dropped.
    files: readonly File[];
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const image_crop = create_image_crop();
    const [cropper, set_cropper] = createSignal<ImageCropper | undefined>(undefined);
    const [crop_style, set_crop_style] = createSignal<CroppedImageStyle | undefined>(undefined);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const [uploading, set_uploading] = createSignal(false);
    const [confirming_delete, set_confirming_delete] = createSignal(false);
    let file_input: HTMLInputElement | undefined;
    let columns: HTMLDivElement | undefined;

    const has_uploaded_picture = createMemo(
        () => read_setting(state.settings_data, "avatar_source", z.string()) === "U",
    );

    function error_of_files(files: readonly File[], file: File): string | undefined {
        if (files.length > 1) {
            return $t({defaultMessage: "Please just upload one file."});
        }
        if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
            return unsupported_image_text(file);
        }
        return image_file_error(
            file,
            read_setting(state.settings_data, "max_avatar_file_size_mib", z.number()) ??
                DEFAULT_MAX_IMAGE_SIZE_MIB,
        );
    }

    async function open(files: readonly File[]): Promise<void> {
        const [file] = files;
        if (file === undefined || uploading()) {
            return;
        }
        const file_error = error_of_files(files, file);
        set_error(file_error);
        if (file_error !== undefined) {
            return;
        }
        set_cropper(undefined);
        set_crop_style(undefined);
        set_uploading(true);
        try {
            if ((await image_crop.open(file)) === "cannot_show") {
                // The browser can't show it, but the server may.
                await upload_avatar(account, file);
            }
        } catch (request_error) {
            set_error(error_message(request_error));
        } finally {
            set_uploading(false);
        }
    }

    onSettled(() => {
        void open(untrack(() => props.files));
    });

    // The button that deletes is gone once the picture is, and the
    // focus can't move while the question is open.
    createEffect(
        () => !has_uploaded_picture() && !confirming_delete(),
        (is_deleted) => {
            if (is_deleted) {
                columns
                    ?.querySelector<HTMLButtonElement>(":scope .profile-picture-choose")
                    ?.focus();
            }
        },
        {defer: true},
    );

    // The button that opened the image is gone. In a low window, the
    // first of the places stays in view beside the picture.
    createEffect(cropper, (ready) => {
        if (ready !== undefined) {
            columns
                ?.querySelector<HTMLInputElement>(":scope .image-crop-zoom")
                ?.focus({preventScroll: true});
        }
    });

    const picture_error = (): JSX.Element => (
        <Show when={error()}>
            {(message) => (
                <p class="profile-picture-error" role="alert">
                    <CircleAlertIcon class="profile-picture-error-icon" />
                    <span>{message()}</span>
                </p>
            )}
        </Show>
    );

    const cropped_picture = (size_class: string): JSX.Element => (
        <span class={["cropped-picture", size_class]}>
            <img
                class="cropped-picture-image"
                src={image_crop.image()?.url}
                alt=""
                style={crop_style()}
            />
        </span>
    );
    const current_picture = (size_class: string): JSX.Element => (
        <UserPicture
            class={["current-picture", size_class]}
            user_id={state.current_user_id}
            url={props.image_url}
        />
    );

    return (
        <>
            <SettingsDialog
                class="profile-picture-dialog"
                title={$t({defaultMessage: "Your picture"})}
                submit_label={
                    image_crop.image() === undefined
                        ? undefined
                        : $t({defaultMessage: "Use this picture"})
                }
                submit_disabled={cropper() === undefined}
                cancel_label={
                    image_crop.image() === undefined ? $t({defaultMessage: "Done"}) : undefined
                }
                on_submit={async () => {
                    // No other photo may take its place meanwhile.
                    set_uploading(true);
                    try {
                        await upload_avatar(
                            account,
                            await cropped_file(cropper()!, image_crop.image()!),
                        );
                    } finally {
                        set_uploading(false);
                    }
                }}
                on_open={(dialog) => {
                    dialog
                        .querySelector<HTMLButtonElement>(":scope .profile-picture-choose")
                        ?.focus();
                }}
                on_close={props.on_close}
                on_drop_files={(files) => {
                    void open(files);
                }}
            >
                <div
                    ref={(element) => {
                        columns = element;
                    }}
                    class="profile-picture-columns"
                >
                    <Show
                        when={image_crop.image()}
                        keyed
                        fallback={
                            <div class="profile-picture-now">
                                {current_picture("profile-picture-large")}
                                {picture_error()}
                                <div class="profile-picture-buttons">
                                    <SettingsButton
                                        class="profile-picture-choose"
                                        variant="neutral"
                                        busy={uploading()}
                                        icon={
                                            <Show
                                                when={uploading()}
                                                fallback={
                                                    <ImageIcon class="settings-button-icon" />
                                                }
                                            >
                                                <Spinner class="settings-button-icon" />
                                            </Show>
                                        }
                                        on_click={() => {
                                            file_input?.click();
                                        }}
                                    >
                                        {error() === undefined
                                            ? $t({defaultMessage: "Choose a photo"})
                                            : $t({defaultMessage: "Choose another photo"})}
                                    </SettingsButton>
                                    <Show when={has_uploaded_picture()}>
                                        <SettingsButton
                                            variant="danger"
                                            on_click={() => {
                                                set_confirming_delete(true);
                                            }}
                                        >
                                            {$t({defaultMessage: "Delete"})}
                                        </SettingsButton>
                                    </Show>
                                </div>
                            </div>
                        }
                    >
                        {(image) => (
                            <div class="profile-picture-crop">
                                <ImageCropArea
                                    image={image}
                                    target="user_avatar"
                                    on_ready={set_cropper}
                                    on_change={(view) => {
                                        set_crop_style(view.style);
                                    }}
                                />
                                {picture_error()}
                            </div>
                        )}
                    </Show>
                    <PicturePlaces
                        picture={(size_class) => (
                            <Show
                                when={crop_style() !== undefined}
                                fallback={current_picture(size_class)}
                            >
                                {cropped_picture(size_class)}
                            </Show>
                        )}
                    />
                    <input
                        ref={(element) => {
                            file_input = element;
                        }}
                        type="file"
                        hidden
                        accept={SUPPORTED_IMAGE_TYPES.join(",")}
                        onChange={(event) => {
                            const files = [...(event.currentTarget.files ?? [])];
                            // So that the same file can be chosen again.
                            event.currentTarget.value = "";
                            void open(files);
                        }}
                    />
                </div>
            </SettingsDialog>
            {/* A form of its own, so not inside the one above. */}
            <Show when={confirming_delete()}>
                <DeletePictureDialog
                    on_close={() => {
                        set_confirming_delete(false);
                    }}
                />
            </Show>
        </>
    );
}
