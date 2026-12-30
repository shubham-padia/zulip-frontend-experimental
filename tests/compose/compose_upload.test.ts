import {describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {
    dropped_files,
    failed_upload_problem,
    replace_text,
    replace_upload_links,
    upload_kind,
    upload_markdown,
    upload_placeholder,
    upload_problem,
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

describe("upload_problem", () => {
    it("refuses uploads where the organization turned them off", () => {
        expect(upload_problem({size: 1}, {max_file_upload_size_mib: 0})).toEqual({
            reason: "Your organization has turned uploads off",
        });
    });

    it("refuses files over the size limit, with a size that is over it", () => {
        const limit = {max_file_upload_size_mib: 25};
        const mib = 1024 * 1024;
        const reason = (size: number): string | undefined => upload_problem({size}, limit)?.reason;
        expect(reason(25 * mib)).toBeUndefined();
        expect(reason(25 * mib + 1)).toBe("Too large: 25.1 MB, limit 25 MB");
        expect(reason(41.4 * mib)).toBe("Too large: 41 MB, limit 25 MB");
        expect(upload_problem({size: 41 * mib}, limit)?.fix).toBe("choose_another");
    });
});

describe("failed_upload_problem", () => {
    const api_error = (code: string, http_status: number): ApiError =>
        new ApiError({msg: "Not like this.", code, http_status});

    it("says how far a lost connection got", () => {
        expect(failed_upload_problem(new TypeError("Network error"), 0.649)).toEqual({
            reason: "Connection lost at 64%",
            fix: "try_again",
        });
    });

    it("tells a full storage from what else the server refuses", () => {
        expect(failed_upload_problem(api_error("BAD_REQUEST", 413), 0)).toEqual({
            reason: "Your organization has no storage left",
        });
        // From a proxy in front of the server.
        expect(failed_upload_problem(api_error("BAD_RESPONSE", 413), 0).reason).toBe(
            "An unknown error occurred.",
        );
        expect(failed_upload_problem(api_error("BAD_REQUEST", 400), 0)).toEqual({
            reason: "Not like this.",
            fix: "try_again",
        });
    });
});

describe("dropped_files", () => {
    it("tells folders from files", () => {
        const files = ["a.txt", "photos", "b.txt"].map((name) => new File(["x"], name));
        const item = (
            isDirectory: boolean,
            name: string,
            kind = "file",
        ): {kind: string; webkitGetAsEntry: () => {isDirectory: boolean; name: string}} => ({
            kind,
            webkitGetAsEntry: () => ({isDirectory, name}),
        });
        expect(
            dropped_files({
                files,
                items: [
                    item(false, "text", "string"),
                    item(false, "a.txt"),
                    item(true, "photos"),
                    // Some browsers have no entry for a file.
                    {kind: "file", webkitGetAsEntry: () => null},
                ],
            }),
        ).toEqual({files: [files[0], files[2]], folders: ["photos"]});
    });
});

describe("upload_kind", () => {
    it("goes by the end of the name", () => {
        expect(["a.JPG", "a.webm", "a.pdf", "jpg"].map((name) => upload_kind(name))).toEqual([
            "image",
            "video",
            "file",
            "file",
        ]);
    });
});

describe("replace_upload_links", () => {
    it("finds links to uploaded files only", () => {
        const found: string[] = [];
        const text = replace_upload_links(
            "![a b.png](/user_uploads/2/ab/a.png), [](/user_uploads/2/cd/c.txt) [x](/help)",
            ({markdown, filename}) => {
                found.push(markdown);
                return filename;
            },
        );
        expect(text).toBe("a b.png, c.txt [x](/help)");
        expect(found).toEqual([
            "![a b.png](/user_uploads/2/ab/a.png)",
            "[](/user_uploads/2/cd/c.txt)",
        ]);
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
