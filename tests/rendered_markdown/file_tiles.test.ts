// @vitest-environment jsdom

import {expect, it} from "vitest";

import {process_file_links} from "../../src/rendered_markdown/file_tiles.ts";
import {upload_path} from "../../src/rendered_markdown/postprocess_content.ts";

// The type and kind of each link that is a tile, or undefined for the
// ones that stay links.
function tiles(html: string): (string | undefined)[] {
    const template = document.createElement("template");
    template.innerHTML = html;
    const text = template.content.textContent;
    process_file_links(template.content, upload_path);
    expect(template.content.textContent).toBe(text);
    return [...template.content.querySelectorAll<HTMLElement>("a")].map((link) =>
        link.classList.contains("file-tile")
            ? `${link.dataset["fileType"]} ${link.dataset["fileKind"]}`
            : undefined,
    );
}

const link = (name: string): string => `<a href="/user_uploads/2/ab/xyz/${name}">${name}</a>`;

it("shows files on lines of their own as tiles", () => {
    expect(
        tiles(`<p>The numbers:<br>\n${link("a.pdf")}<br>\n${link("b.CSV")}<br>\n${link("c")}</p>`),
    ).toEqual(["PDF pdf", "CSV sheet", "File other"]);
    // Spaces before the end of the line do not show.
    expect(tiles(`<p>${link("a.pdf")} <br>\nIt has the numbers.</p>`)).toEqual(["PDF pdf"]);
});

it("leaves links within text, media and other sites' files alone", () => {
    expect(tiles(`<p>See ${link("a.pdf")}</p><p>${link("a.pdf")} has it.</p>`)).toEqual([
        undefined,
        undefined,
    ]);
    expect(tiles(`<ul><li>${link("a.pdf")}</li></ul>`)).toEqual([undefined]);
    expect(tiles(`<p>${link("photo.png")}</p>`)).toEqual([undefined]);
    expect(tiles('<p><a href="https://example.com/a.pdf">a.pdf</a></p>')).toEqual([undefined]);
});
