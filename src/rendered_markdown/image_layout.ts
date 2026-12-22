// Where a message's images show: in the line of text they are part
// of, or in a gallery with the images and videos beside them. From
// zulip/zulip's web/src/postprocess_content.ts (Apache-2.0).

// Whether the image shares its line with text or other elements. A
// line break beside it, or nothing at all, sets it apart.
function is_inline_with_text(image: Element): boolean {
    const siblings = [image.previousSibling, image.nextSibling];
    if (siblings.every((sibling) => sibling === null)) {
        return false;
    }
    return siblings.every((sibling) => sibling?.nodeValue !== "\n" && sibling?.nodeName !== "BR");
}

// Wraps each image that the Markdown ![alt](url) shows in a link to
// the original, as the server does with previews of linked images.
export function wrap_inline_images(content: DocumentFragment): void {
    for (const image of content.querySelectorAll<HTMLElement>(".inline-image")) {
        const original_src = image.dataset["originalSrc"];
        if (original_src === undefined) {
            continue;
        }
        const wrapper = document.createElement("span");
        wrapper.className = "message-media-inline-image";
        if (image.parentElement?.tagName === "P" && !is_inline_with_text(image)) {
            wrapper.classList.add("message-media-gallery-image");
            // The gallery starts its own line.
            const previous = image.previousElementSibling;
            if (previous?.tagName === "BR") {
                previous.remove();
            }
        } else if (image.previousSibling === null) {
            wrapper.classList.add("message-media-opens-line");
        }
        const link = document.createElement("a");
        link.setAttribute("href", original_src);
        link.title = image.getAttribute("alt") ?? "";
        image.replaceWith(wrapper);
        link.append(image);
        wrapper.append(link);
    }
}

// Puts images and videos that follow each other in one gallery.
export function make_galleries(content: DocumentFragment): void {
    for (const media of content.querySelectorAll(
        ".message-media-gallery-image, .message-media-preview-image, .message-media-preview-video",
    )) {
        let gallery = media.previousElementSibling;
        if (gallery?.classList.contains("message-thumbnail-gallery") !== true) {
            // A paragraph cannot contain a <div>.
            gallery = document.createElement(
                media.classList.contains("message-media-gallery-image") ? "span" : "div",
            );
            gallery.className = "message-thumbnail-gallery";
            media.before(gallery);
        }
        gallery.append(media);
        if (gallery.nextElementSibling?.tagName === "BR") {
            gallery.nextElementSibling.remove();
        }
    }
}
