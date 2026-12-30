// The data behind the uploaded files section, as zulip/zulip's
// web/src/attachments_ui.ts (Apache-2.0): the fetched list of the
// user's uploads, with the changes attachment events made since, and
// the organization's use of its upload quota.

import * as z from "zod/mini";

import type {ServerAttachment} from "../api/attachments.ts";
import {attachment_schema} from "../api/attachments.ts";
import type {AttachmentChanges, SettingsData} from "../settings_data.ts";
import {attachment_changes_key, read_setting} from "../settings_data.ts";

export type Attachment = {
    id: number;
    name: string;
    path_id: string;
    size: number;
    // Seconds since the epoch.
    create_time: number;
    message_ids: number[];
};

const changes_schema = z.object({
    by_id: z.record(z.string(), z.nullable(z.unknown())),
    upload_space_used: z.number(),
});

// Before feature level 443, create_time was in milliseconds.
const create_time_in_seconds_feature_level = 443;

function convert_attachment(attachment: ServerAttachment, feature_level: number): Attachment {
    return {
        id: attachment.id,
        name: attachment.name,
        path_id: attachment.path_id,
        size: attachment.size,
        create_time:
            feature_level < create_time_in_seconds_feature_level
                ? Math.floor(attachment.create_time / 1000)
                : attachment.create_time,
        message_ids:
            attachment.message_ids ?? (attachment.messages ?? []).map((message) => message.id),
    };
}

function read_changes(data: SettingsData): AttachmentChanges {
    const parsed = changes_schema.safeParse(data[attachment_changes_key]);
    if (!parsed.success) {
        return {by_id: {}, upload_space_used: undefined};
    }
    const by_id: AttachmentChanges["by_id"] = {};
    for (const [id, value] of Object.entries(parsed.data.by_id)) {
        const attachment = attachment_schema.safeParse(value);
        if (value === null || attachment.success) {
            by_id[Number(id)] = attachment.success ? attachment.data : null;
        }
    }
    return {by_id, upload_space_used: parsed.data.upload_space_used};
}

// The fetched list and upload_space_used, with every change that
// attachment events made on top.
export function current_attachments(
    data: SettingsData,
    fetched: {attachments: ServerAttachment[]; upload_space_used: number},
): {attachments: Attachment[]; upload_space_used: number} {
    const feature_level = read_setting(data, "zulip_feature_level", z.number()) ?? 0;
    const changes = read_changes(data);
    const by_id = new Map<number, ServerAttachment>();
    for (const attachment of fetched.attachments) {
        by_id.set(attachment.id, attachment);
    }
    for (const [id, attachment] of Object.entries(changes.by_id)) {
        if (attachment === null) {
            by_id.delete(Number(id));
        } else {
            by_id.set(Number(id), attachment_schema.parse(attachment));
        }
    }
    return {
        attachments: Array.from(by_id.values(), (attachment) =>
            convert_attachment(attachment, feature_level),
        ),
        upload_space_used: changes.upload_space_used ?? fetched.upload_space_used,
    };
}

// As attachments_ui.bytes_to_size: such as "102 B", "4.5 KB" or
// "12 MB", in powers of 1000, or of 1024 for the quota.
export function bytes_to_size(bytes: number, kb_with_1024_bytes = false): string {
    const kb_size = kb_with_1024_bytes ? 1024 : 1000;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    if (bytes === 0) {
        return "0 B";
    }
    const i = Math.min(Math.trunc(Math.log(bytes) / Math.log(kb_size)), sizes.length - 1);
    let size = Math.round(bytes / kb_size ** i);
    if (i > 0 && size < 10) {
        size = Math.round((bytes / kb_size ** i) * 10) / 10;
    }
    return `${size} ${sizes[i] ?? ""}`;
}

export function mib_to_bytes(mib: number): number {
    return mib * 1024 * 1024;
}

// The share of the quota used, in percent. Both are in bytes.
export function percentage_used_space(space_used: number, quota: number): number {
    return (100 * space_used) / quota;
}

const NEARLY_FULL_PERCENT = 95;

export function is_nearly_full(space_used: number, quota: number): boolean {
    return percentage_used_space(space_used, quota) >= NEARLY_FULL_PERCENT;
}

// By the first message, files in no message last.
export function sort_mentioned_in(a: Attachment, b: Attachment): number {
    const a_id = a.message_ids[0];
    const b_id = b.message_ids[0];
    if (a_id === undefined) {
        return b_id === undefined ? 0 : 1;
    }
    if (b_id === undefined) {
        return -1;
    }
    return a_id - b_id;
}
