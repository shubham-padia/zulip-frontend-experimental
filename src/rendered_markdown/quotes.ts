// Quotes of a message start with a line that says who wrote it and
// links to it, as "Quote message" writes it. That line shows as the
// quote's first row, with the person's picture and the time of the
// message. Its text stays the same, for copying and quoting.

import {
    known_picture_kind,
    load_picture_kind,
    picture_src,
} from "../user_picture/generated_pictures.ts";
import {initials_color_class, name_initials} from "../user_picture/initials.ts";

// The id at the end of a link to a message, such as
// "/#narrow/channel/9-Denmark/topic/lunch/near/12".
const MESSAGE_LINK_HASH = /#narrow\/.*\/near\/(\d+)$/;

export type QuoteSource = {
    line: HTMLElement;
    link: HTMLAnchorElement;
    author_id: number;
    message_id: number;
};

// Marks the lines before quotes that hold only a silent mention and a
// link to a message, and returns them.
export function process_quotes(content: DocumentFragment): QuoteSource[] {
    const quote_sources: QuoteSource[] = [];
    for (const quote of content.querySelectorAll("blockquote")) {
        const line = quote.previousElementSibling;
        if (!(line instanceof HTMLParagraphElement) || line.childElementCount !== 2) {
            continue;
        }
        const [mention, link] = line.children;
        if (
            !(mention instanceof HTMLElement) ||
            !mention.matches(".user-mention.silent") ||
            !(link instanceof HTMLAnchorElement)
        ) {
            continue;
        }
        const message_id = MESSAGE_LINK_HASH.exec(link.getAttribute("href") ?? "")?.[1];
        const other_text = [...line.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent)
            .join("");
        // A quote from another conversation also names that one.
        if (message_id === undefined || !/^[\s:：]*$/.test(other_text)) {
            continue;
        }
        line.classList.add("quote-source");
        mention.classList.add("quote-author");
        link.classList.add("quote-link");
        quote_sources.push({
            line,
            link,
            author_id: Number(mention.dataset["userId"]),
            message_id: Number(message_id),
        });
    }
    return quote_sources;
}

// Shows the author's picture, or their initials, as UserPicture does,
// unless another picture is to show by the time it has loaded. It is a
// style of the line, which holds only the message's text.
export async function show_quote_picture(
    {line, author_id}: QuoteSource,
    author: {picture_url: string; name: string},
    is_current: () => boolean,
): Promise<void> {
    const {picture_url, name} = author;
    const kind = known_picture_kind(picture_url) ?? (await load_picture_kind(picture_url));
    if (!is_current()) {
        return;
    }
    const initials = name_initials(name).join("");
    if (kind === "generated" && initials !== "") {
        line.classList.add("quote-source-initials", initials_color_class(author_id));
        line.dataset["initials"] = initials;
        return;
    }
    line.classList.remove("quote-source-initials");
    line.style.setProperty("--quote-picture", `url(${JSON.stringify(picture_src(picture_url))})`);
}
