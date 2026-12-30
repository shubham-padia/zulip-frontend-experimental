// @vitest-environment jsdom

import {expect, it} from "vitest";

import {process_file_links} from "../../src/rendered_markdown/file_chips.ts";
import {upload_path} from "../../src/rendered_markdown/postprocess_content.ts";

function process(html: string): HTMLElement {
    const root = document.createElement("div");
    const template = document.createElement("template");
    template.innerHTML = html;
    const text = template.content.textContent;
    process_file_links(template.content, upload_path);
    expect(template.content.textContent).toBe(text);
    root.append(template.content);
    return root;
}

// The icon of each link that is a chip, or undefined for the ones that
// stay links.
function chips(html: string): (string | undefined)[] {
    return [...process(html).querySelectorAll<HTMLElement>("a")].map((link) =>
        link.classList.contains("file-chip")
            ? /zulip-icon-(\S+)/.exec(link.querySelector("svg")!.getAttribute("class")!)![1]
            : undefined,
    );
}

const link = (name: string): string => `<a href="/user_uploads/2/ab/xyz/${name}">${name}</a>`;

it("shows files on lines of their own as chips", () => {
    expect(
        chips(`<p>The numbers:<br>\n${link("a.pdf")}<br>\n${link("b.CSV")}<br>\n${link("c")}</p>`),
    ).toEqual(["file-text", "file-spreadsheet", "file"]);
    expect(chips(`<p>${link("a.pptx")}<br>\n${link("b.zip")}</p>`)).toEqual([
        "file-slides",
        "file-archive",
    ]);
    // Spaces before the end of the line do not show.
    expect(chips(`<p>${link("a.pdf")} <br>\nIt has the numbers.</p>`)).toEqual(["file-text"]);
    // Several may share a line.
    expect(
        chips(`<p>The numbers:<br>\n${link("a.pdf")} ${link("b.csv")} ${link("c.zip")}</p>`),
    ).toEqual(["file-text", "file-spreadsheet", "file-archive"]);
});

it("leaves links within text, media and other sites' files alone", () => {
    expect(chips(`<p>See ${link("a.pdf")}</p><p>${link("a.pdf")} has it.</p>`)).toEqual([
        undefined,
        undefined,
    ]);
    expect(chips(`<p>${link("a.pdf")} ${link("b.csv")} and ${link("c.zip")}</p>`)).toEqual([
        undefined,
        undefined,
        undefined,
    ]);
    expect(chips(`<ul><li>${link("a.pdf")}</li></ul>`)).toEqual([undefined]);
    expect(chips(`<p>${link("photo.png")}</p>`)).toEqual([undefined]);
    expect(chips('<p><a href="https://example.com/a.pdf">a.pdf</a></p>')).toEqual([undefined]);
});

it("puts chips side by side, and keeps their line breaks", () => {
    const root = process(
        `<p>The numbers:<br>\n${link("a.pdf")}<br>\n${link("b.zip")}<br>\nThat is all.</p>`,
    );
    const [box, ...others] = root.querySelectorAll(".file-chip-break");
    expect(others).toEqual([]);
    expect(box!.innerHTML).toBe("<br>\n");
    expect(box!.previousElementSibling!.textContent).toBe("a.pdf");
    expect(box!.nextElementSibling!.textContent).toBe("b.zip");
    // Those before and after the chips still break the line.
    expect(root.querySelectorAll(":scope p > br")).toHaveLength(2);
});
