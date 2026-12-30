import {expect, it} from "vitest";

import {file_extension, file_kind} from "../src/file_kind.ts";

it("tells the kind of a file by its name", () => {
    expect(file_extension("Report.PDF")).toBe("pdf");
    expect(file_extension("Makefile")).toBe("");
    expect(
        ["a.png", "a.mov", "a.m4a", "a.docx", "a.PDF", "a.csv", "a.key", "a.tar.gz", "a.py"].map(
            (name) => file_kind(name),
        ),
    ).toEqual([
        "image",
        "video",
        "audio",
        "document",
        "pdf",
        "sheet",
        "slides",
        "archive",
        "other",
    ]);
});
