import {describe, expect, it} from "vitest";

import type {Attachment} from "../../../src/settings/sections/uploaded_files_data.ts";
import {
    bytes_to_size,
    current_attachments,
    is_nearly_full,
    mib_to_bytes,
    percentage_used_space,
    sort_mentioned_in,
} from "../../../src/settings/sections/uploaded_files_data.ts";

const file = {id: 1, name: "a.png", path_id: "2/ab/a.png", size: 100, create_time: 1_700_000_000};

describe("current_attachments", () => {
    it("converts the fetched list", () => {
        expect(
            current_attachments(
                {zulip_feature_level: 527},
                {attachments: [{...file, message_ids: [5]}], upload_space_used: 100},
            ),
        ).toEqual({
            attachments: [
                {
                    id: 1,
                    name: "a.png",
                    path_id: "2/ab/a.png",
                    size: 100,
                    create_time: 1_700_000_000,
                    message_ids: [5],
                },
            ],
            upload_space_used: 100,
        });
    });

    it("reads old servers' milliseconds and messages", () => {
        const {attachments} = current_attachments(
            {zulip_feature_level: 400},
            {
                attachments: [{...file, create_time: 1_700_000_000_500, messages: [{id: 7}]}],
                upload_space_used: 100,
            },
        );
        expect(attachments[0]).toMatchObject({create_time: 1_700_000_000, message_ids: [7]});
        const no_level = current_attachments({}, {attachments: [file], upload_space_used: 0});
        expect(no_level.attachments[0]).toMatchObject({create_time: 1_700_000, message_ids: []});
    });

    it("lays the events' changes over the fetched list", () => {
        const data = {
            zulip_feature_level: 527,
            attachment_changes: {
                by_id: {
                    1: null,
                    2: {...file, id: 2, name: "b.pdf", message_ids: []},
                    3: {id: 3},
                },
                upload_space_used: 250,
            },
        };
        expect(current_attachments(data, {attachments: [file], upload_space_used: 100})).toEqual({
            attachments: [
                {
                    id: 2,
                    name: "b.pdf",
                    path_id: "2/ab/a.png",
                    size: 100,
                    create_time: 1_700_000_000,
                    message_ids: [],
                },
            ],
            upload_space_used: 250,
        });
    });

    it("ignores malformed changes", () => {
        const data = {zulip_feature_level: 527, attachment_changes: {by_id: 5}};
        expect(
            current_attachments(data, {attachments: [file], upload_space_used: 100}).attachments,
        ).toHaveLength(1);
    });
});

describe("sizes", () => {
    it("formats bytes as the web app", () => {
        expect(bytes_to_size(0)).toBe("0 B");
        expect(bytes_to_size(102)).toBe("102 B");
        expect(bytes_to_size(4500)).toBe("4.5 KB");
        expect(bytes_to_size(12_000_000)).toBe("12 MB");
        expect(bytes_to_size(1024, true)).toBe("1 KB");
        expect(bytes_to_size(5e18)).toBe("5000000 TB");
    });

    it("computes the share of the quota", () => {
        expect(mib_to_bytes(2)).toBe(2_097_152);
        expect(percentage_used_space(mib_to_bytes(1), mib_to_bytes(8))).toBe(12.5);
        expect(is_nearly_full(94, 100)).toBe(false);
        expect(is_nearly_full(95, 100)).toBe(true);
    });
});

describe("sort_mentioned_in", () => {
    const with_ids = (message_ids: number[]): Attachment => ({
        id: 1,
        name: "",
        path_id: "",
        size: 0,
        create_time: 0,
        message_ids,
    });

    it("sorts by the first message, unused files last", () => {
        expect(sort_mentioned_in(with_ids([3]), with_ids([5]))).toBeLessThan(0);
        expect(sort_mentioned_in(with_ids([]), with_ids([5]))).toBe(1);
        expect(sort_mentioned_in(with_ids([5]), with_ids([]))).toBe(-1);
        expect(sort_mentioned_in(with_ids([]), with_ids([]))).toBe(0);
    });
});
