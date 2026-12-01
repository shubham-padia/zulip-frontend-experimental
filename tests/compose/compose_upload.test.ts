import {describe, expect, it} from "vitest";

import {
    contains_folder,
    folder_upload_error,
    replace_text,
    upload_error,
    upload_markdown,
    upload_placeholder,
} from "../../src/compose/compose_upload.ts";

describe("upload_placeholder", () => {
    it("names the file", () => {
        expect(upload_placeholder("cat.png")).toBe("[Uploading cat.png…]()");
    });
});

describe("upload_markdown", () => {
    const result = {url: "/user_uploads/2/ab/cat.png", filename: "cat [1].png"};

    it("links the file, without brackets in its name", () => {
        expect(upload_markdown("text/plain", result, 500)).toBe(
            "[cat 1.png](/user_uploads/2/ab/cat.png)",
        );
    });

    it("shows images where the server renders the syntax", () => {
        expect(upload_markdown("image/png", result, 437)).toBe(
            "![cat 1.png](/user_uploads/2/ab/cat.png)",
        );
        expect(upload_markdown("image/png", result, 436)).toBe(
            "[cat 1.png](/user_uploads/2/ab/cat.png)",
        );
        expect(upload_markdown("image/svg+xml", result, 500)).toBe(
            "[cat 1.png](/user_uploads/2/ab/cat.png)",
        );
    });

    it("plays audio where the server renders the syntax", () => {
        expect(upload_markdown("audio/mpeg", result, 405)).toBe(
            "![cat 1.png](/user_uploads/2/ab/cat.png)",
        );
        expect(upload_markdown("audio/mpeg", result, 404)).toBe(
            "[cat 1.png](/user_uploads/2/ab/cat.png)",
        );
    });
});

describe("upload_error", () => {
    it("refuses uploads where the organization turned them off", () => {
        expect(upload_error({name: "a.txt", size: 1}, {max_file_upload_size_mib: 0})).toBe(
            "File and image uploads have been disabled for this organization.",
        );
    });

    it("refuses files over the size limit", () => {
        const limit = {max_file_upload_size_mib: 1};
        expect(upload_error({name: "a.txt", size: 1024 * 1024}, limit)).toBeUndefined();
        expect(upload_error({name: "big.zip", size: 1024 * 1024 + 1}, limit)).toBe(
            "big.zip exceeds the maximum file size for attachments (1 MB).",
        );
    });
});

describe("contains_folder", () => {
    function items(
        entries: ({isDirectory: boolean} | null)[],
        kind = "file",
    ): {kind: string; webkitGetAsEntry: () => {isDirectory: boolean} | null}[] {
        return entries.map((entry) => ({kind, webkitGetAsEntry: () => entry}));
    }

    it("finds folders among dropped files", () => {
        expect(contains_folder(items([{isDirectory: false}, null]))).toBe(false);
        expect(contains_folder(items([{isDirectory: false}, {isDirectory: true}]))).toBe(true);
        expect(contains_folder(items([{isDirectory: true}], "string"))).toBe(false);
        expect(folder_upload_error()).toBe(
            "Folders can't be uploaded. Instead, please upload the files you need.",
        );
    });
});

describe("replace_text", () => {
    it("replaces the first copy and keeps the cursor in place", () => {
        expect(
            replace_text({text: "a [x]() b [x]()", start: 15, end: 15}, "[x]()", "LINK"),
        ).toEqual({text: "a LINK b [x]()", start: 14, end: 14});
        expect(replace_text({text: "ab [x]()", start: 1, end: 2}, "[x]()", "")).toEqual({
            text: "ab ",
            start: 1,
            end: 2,
        });
        expect(replace_text({text: "[x]()", start: 2, end: 2}, "[x]()", "LONG")).toEqual({
            text: "LONG",
            start: 4,
            end: 4,
        });
        expect(replace_text({text: "nothing", start: 0, end: 0}, "[x]()", "")).toBeUndefined();
    });
});
