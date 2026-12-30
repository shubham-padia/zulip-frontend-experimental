// A row of the uploaded files table, and the question that takes its
// place before the file is deleted.

import "./uploaded_file_row.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {error_text} from "../../api/error_text.ts";
import {Button} from "../../controls/button.tsx";
import {$t} from "../../i18n.ts";
import {DownloadIcon, TrashIcon} from "../../icons.tsx";
import {download_file, upload_download_url} from "../../links.ts";
import {use_app} from "../../state/app_context.ts";
import {find_channel} from "../../state/channel_info.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";

import {FileConversations} from "./file_conversations.tsx";
import {FilePicture} from "./file_picture.tsx";
import type {MessageLookup} from "./message_lookup.ts";
import {format_settings_date} from "./settings_date.ts";
import type {Attachment} from "./uploaded_files_data.ts";
import {bytes_to_size} from "./uploaded_files_data.ts";

export const COLUMN_COUNT = 5;

export function UploadedFileRow(props: {
    attachment: Attachment;
    now: Date;
    lookup: MessageLookup;
    on_delete: () => void;
}): JSX.Element {
    const name_id = createUniqueId();
    return (
        <tr class="settings-table-row uploaded-file-row" data-attachment-id={props.attachment.id}>
            <td class="settings-table-cell settings-table-cell-truncate">
                <a
                    class="uploaded-file"
                    href={`/user_uploads/${props.attachment.path_id}`}
                    data-tooltip={$t({defaultMessage: "View file"})}
                    data-tooltip-note={props.attachment.name}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <FilePicture name={props.attachment.name} path_id={props.attachment.path_id} />
                    <span id={name_id} dir="auto" class="uploaded-file-name">
                        {props.attachment.name}
                    </span>
                </a>
            </td>
            <td class="settings-table-cell settings-table-cell-truncate settings-table-cell-line">
                <FileConversations
                    message_ids={props.attachment.message_ids}
                    lookup={props.lookup}
                />
            </td>
            <td class="settings-table-cell settings-table-cell-muted">
                {format_settings_date(props.attachment.create_time, props.now)}
            </td>
            <td class="settings-table-cell settings-table-cell-muted uploaded-file-size">
                {bytes_to_size(props.attachment.size)}
            </td>
            <td class="settings-table-cell settings-table-actions-cell">
                <div class="settings-table-actions">
                    <SettingsIconButton
                        label={$t({defaultMessage: "Download"})}
                        subject_id={name_id}
                        icon={DownloadIcon}
                        on_click={() => {
                            const {path_id, name} = props.attachment;
                            download_file(upload_download_url(`/user_uploads/${path_id}`), name);
                        }}
                    />
                    <SettingsIconButton
                        class="uploaded-file-delete"
                        label={$t({defaultMessage: "Delete"})}
                        subject_id={name_id}
                        icon={TrashIcon}
                        intent="danger"
                        on_click={() => {
                            props.on_delete();
                        }}
                    />
                </div>
            </td>
        </tr>
    );
}

export function DeleteFileRow(props: {
    attachment: Attachment;
    lookup: MessageLookup;
    on_keep: () => void;
    on_delete: () => Promise<void>;
}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const text_id = createUniqueId();
    const [deleting, set_deleting] = createSignal(false);
    const [error, set_error] = createSignal<string>();

    // A file on its way out can't be kept any more.
    function keep(): void {
        if (!deleting()) {
            props.on_keep();
        }
    }

    // The name of the channel that the only message is in.
    const channel_name = (): string | undefined => {
        const [message_id, ...others] = props.attachment.message_ids;
        if (message_id === undefined || others.length > 0) {
            return undefined;
        }
        const message = props.lookup.find(message_id);
        return typeof message === "object" && message.type === "stream"
            ? find_channel(state, message.stream_id)?.name
            : undefined;
    };
    const consequence = (): string => {
        const channel = channel_name();
        return channel === undefined
            ? $t(
                  {
                      defaultMessage:
                          "{count, plural, =0 {It is in no message.} one {Its message stays, but the file is gone for everybody.} other {Its messages stay, but the file is gone for everybody.}} This cannot be undone.",
                  },
                  {count: props.attachment.message_ids.length},
              )
            : $t(
                  {
                      defaultMessage:
                          "The message in {channel} stays, but the file is gone for everybody. This cannot be undone.",
                  },
                  {channel},
              );
    };

    async function delete_file(): Promise<void> {
        if (deleting()) {
            return;
        }
        set_deleting(true);
        set_error(undefined);
        try {
            await props.on_delete();
        } catch (error) {
            set_error(error_text(error));
            set_deleting(false);
        }
    }

    return (
        <tr class="settings-table-row delete-file-row" data-attachment-id={props.attachment.id}>
            <td class="settings-table-cell delete-file-cell" colspan={COLUMN_COUNT}>
                <div
                    class="delete-file-question"
                    role="alertdialog"
                    aria-labelledby={title_id}
                    aria-describedby={text_id}
                    onKeyDown={(event) => {
                        // It closes the question, not the settings.
                        if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            keep();
                        }
                    }}
                >
                    <FilePicture name={props.attachment.name} path_id={props.attachment.path_id} />
                    <div class="delete-file-text">
                        <div id={title_id} class="delete-file-title">
                            {$t(
                                {defaultMessage: "Delete {file_name}?"},
                                {file_name: props.attachment.name},
                            )}
                        </div>
                        <div id={text_id}>{consequence()}</div>
                        <Show when={error()}>
                            {(message) => (
                                <div class="delete-file-error" role="alert">
                                    {$t({defaultMessage: "Failed: {error}"}, {error: message()})}
                                </div>
                            )}
                        </Show>
                    </div>
                    <div class="delete-file-buttons">
                        <Button
                            class="delete-file-keep"
                            variant="secondary"
                            aria-disabled={deleting() ? "true" : undefined}
                            onClick={keep}
                        >
                            {$t({defaultMessage: "Keep"})}
                        </Button>
                        <Button
                            variant="danger"
                            // The disabled attribute would drop the focus.
                            aria-disabled={deleting() ? "true" : undefined}
                            onClick={() => {
                                void delete_file();
                            }}
                        >
                            {$t({defaultMessage: "Delete"})}
                        </Button>
                    </div>
                </div>
            </td>
        </tr>
    );
}
