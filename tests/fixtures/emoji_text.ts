// An element's text with each emoji image read as its Unicode emoji,
// for tests of what shows emoji from the user's emoji set as images,
// such as EmojiGlyph.
export function text_with_emoji(element: Element): string {
    // A holder, so that the element can be an image itself.
    const copy = document.createElement("div");
    copy.append(element.cloneNode(true));
    for (const image of copy.querySelectorAll("img")) {
        const code = /\/([\da-f]+(?:-[\da-f]+)*)\.png$/.exec(image.getAttribute("src") ?? "")?.[1];
        if (code !== undefined) {
            image.replaceWith(
                String.fromCodePoint(...code.split("-").map((part) => Number.parseInt(part, 16))),
            );
        }
    }
    return copy.textContent;
}
