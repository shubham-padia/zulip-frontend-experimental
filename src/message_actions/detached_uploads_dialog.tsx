// The dialog that offers to delete uploaded files once an edit
// removed them from the last message that linked to them, as
// zulip/zulip's attachments_ui.suggest_delete_detached_attachments
// (Apache-2.0). It outlives the edit form, so the popover layer
// holds it.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import type {DetachedUpload} from "../api/messages.ts";
import {$t} from "../i18n.ts";
import {delete_attachment} from "../settings/api/attachments.ts";
import {DialogError, SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import {use_app} from "../state/app_context.ts";

const [detached_uploads, set_detached_uploads] = createSignal<readonly DetachedUpload[]>([]);

export function suggest_delete_uploads(uploads: readonly DetachedUpload[]): void {
    if (uploads.length > 0) {
        set_detached_uploads(uploads);
    }
}

function close(): void {
    set_detached_uploads([]);
}

export function DetachedUploadsDialog(): JSX.Element {
    const {account, state, actions} = use_app();

    // Files that fail to delete stay in the dialog, to try again.
    async function delete_uploads(): Promise<void> {
        const uploads = detached_uploads();
        const results = await Promise.allSettled(
            uploads.map(async (upload) => delete_attachment(account, upload.id)),
        );
        const remaining = uploads.filter((_, index) => results[index]?.status === "rejected");
        set_detached_uploads(remaining);
        if (remaining.length > 0) {
            throw new DialogError($t({defaultMessage: "One or more files could not be deleted."}));
        }
    }

    // Files need the API key, so they open from an object URL.
    async function open_upload(upload: DetachedUpload): Promise<void> {
        try {
            const link = document.createElement("a");
            link.href = await actions.get_upload_url(`/user_uploads/${upload.path_id}`);
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.click();
        } catch {
            // The file stays in the list, to try again.
        }
    }

    const settings_link = {
        "z-link": (chunks: JSX.Element[]) => (
            <a href="#settings/uploaded-files" onClick={close}>
                {chunks}
            </a>
        ),
    };

    return (
        <Show when={detached_uploads().length > 0}>
            <Portal>
                <SettingsDialog
                    title={$t({defaultMessage: "Delete uploaded files?"})}
                    submit_label={$t({defaultMessage: "Delete"})}
                    submit_variant="danger"
                    cancel_label={$t({defaultMessage: "Don't delete"})}
                    on_submit={delete_uploads}
                    on_close={close}
                    over_feed
                >
                    <p class="settings-dialog-text">
                        {state.realm.realm_message_edit_history_visibility_policy === "none"
                            ? $t_jsx(
                                  {
                                      defaultMessage:
                                          "The following <z-link>uploaded files</z-link> are no longer attached to any messages. Would you like to delete them entirely?",
                                  },
                                  settings_link,
                              )
                            : $t_jsx(
                                  {
                                      defaultMessage:
                                          "The following <z-link>uploaded files</z-link> are no longer attached to any messages. They can still be accessed from this message's edit history. Would you like to delete them entirely?",
                                  },
                                  settings_link,
                              )}
                    </p>
                    <ul class="settings-dialog-text">
                        <For each={detached_uploads()}>
                            {(upload) => (
                                <li>
                                    <a
                                        class="detached-upload-link"
                                        href={`/user_uploads/${upload.path_id}`}
                                        onClick={(event) => {
                                            event.preventDefault();
                                            void open_upload(upload);
                                        }}
                                    >
                                        {upload.name}
                                    </a>
                                </li>
                            )}
                        </For>
                    </ul>
                </SettingsDialog>
            </Portal>
        </Show>
    );
}
