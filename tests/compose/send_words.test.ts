import {describe, expect, it} from "vitest";

import type {MessageFile} from "../../src/compose/create_uploads.tsx";
import {save_words, send_words} from "../../src/compose/send_words.ts";

function file(label: string, failed = true): MessageFile {
    return {
        label,
        filename: label,
        kind: "file",
        file: undefined,
        controller: undefined,
        status: failed ? {kind: "failed", problem: {reason: ""}} : {kind: "done", markdown: ""},
    };
}

describe("send_words", () => {
    const words = (files: MessageFile[], progress?: number, is_over_limit = false): unknown =>
        send_words(
            {
                files: () => files,
                is_uploading: () => progress !== undefined,
                progress: () => progress ?? 0,
            },
            {is_empty: false, is_over_limit},
        );

    it("says nothing special where it just sends", () => {
        expect(words([])).toBeUndefined();
        expect(words([file("a.txt", false)])).toBeUndefined();
    });

    it("says why it waits", () => {
        expect(words([file("a.txt")], 0.646)).toBe("Uploading, 64%");
        expect(words([], 0.5, true)).toBe("Too long");
    });

    it("names what it leaves out, where there is room", () => {
        expect(words([file("plan.pdf"), file("a.txt", false)])).toBe("Send without plan.pdf");
        expect(words([file("walk-through.mp4")])).toBe("Send without 1 file");
        expect(words([file("a.txt"), file("b.txt")])).toBe("Send without 2 files");
    });

    it("does not offer to send nothing", () => {
        const uploads = {
            files: () => [file("a.txt")],
            is_uploading: () => false,
            progress: () => 0,
        };
        expect(send_words(uploads, {is_empty: true, is_over_limit: false})).toBeUndefined();
    });
});

it("says what saving leaves out, or why it waits", () => {
    const words = (files: MessageFile[], progress?: number): string =>
        save_words({
            files: () => files,
            is_uploading: () => progress !== undefined,
            progress: () => progress ?? 0,
        });
    expect(words([])).toBe("Save");
    expect(words([file("plan.pdf")])).toBe("Save without plan.pdf");
    expect(words([file("a.txt"), file("b.txt")])).toBe("Save without 2 files");
    expect(words([file("a.txt")], 0.646)).toBe("Uploading, 64%");
});
