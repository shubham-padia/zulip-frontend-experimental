// The user's profile picture in their settings, as zulip/zulip's
// image_upload_widget.hbs (Apache-2.0). It opens a window to choose
// another one, which shows the picture where others will see it.

import "../controls/image_upload_widget.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {UserPicture} from "../../user_picture/user_picture.tsx";

import {can_change_avatar} from "./account_data.ts";
import {ProfilePictureDialog} from "./profile_picture_dialog.tsx";

export function ProfilePicture(props: {
    // The picture in its medium size.
    image_url: string;
}): JSX.Element {
    const {state} = use_app();
    // The window, with the files that were dropped on the picture.
    const [dialog, set_dialog] = createSignal<{files: readonly File[]} | undefined>(undefined);
    const editable = (): boolean => can_change_avatar(state);
    return (
        <div class="image-upload-widget profile-avatar">
            <div
                class="image-upload-frame"
                onDragOver={(event) => {
                    if (editable()) {
                        event.preventDefault();
                    }
                }}
                onDrop={(event) => {
                    if (editable()) {
                        event.preventDefault();
                        const files = [...(event.dataTransfer?.files ?? [])];
                        if (files.length > 0) {
                            set_dialog({files});
                        }
                    }
                }}
            >
                <UserPicture
                    class="image-upload-image"
                    user_id={state.current_user_id}
                    url={props.image_url}
                />
                <Show
                    when={editable()}
                    fallback={
                        <span class="image-upload-overlay image-upload-disabled">
                            {$t({
                                defaultMessage: "Avatar changes are disabled in this organization.",
                            })}
                        </span>
                    }
                >
                    <button
                        type="button"
                        class="image-upload-overlay image-upload-button"
                        onClick={() => {
                            set_dialog({files: []});
                        }}
                    >
                        <span class="image-upload-text">
                            {$t({defaultMessage: "Upload new profile picture"})}
                        </span>
                    </button>
                </Show>
            </div>
            <Show when={dialog()} keyed>
                {(opened) => (
                    <ProfilePictureDialog
                        image_url={props.image_url}
                        files={opened.files}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                )}
            </Show>
        </div>
    );
}
