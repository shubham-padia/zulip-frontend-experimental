// Quotes of a message start with a line that says who wrote it and
// links to it, as "Quote message" writes it. That line shows as the
// quote's first row, with the person's picture and the time of the
// message. Its text stays the same, for copying and quoting.

import type {PostprocessContext} from "./postprocess_content.ts";

// The id at the end of a link to a message, such as
// "/#narrow/channel/9-Denmark/topic/lunch/near/12".
const MESSAGE_LINK_HASH = /#narrow\/.*\/near\/(\d+)$/;

export type QuoteLink = {
    link: HTMLAnchorElement;
    message_id: number;
};

// Marks the lines before quotes that hold only a silent mention and a
// link to a message, and returns their links.
export function process_quotes(
    content: DocumentFragment,
    context: PostprocessContext,
): QuoteLink[] {
    const quote_links: QuoteLink[] = [];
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
        const picture = context.user_avatar_url?.(Number(mention.dataset["userId"]));
        if (picture !== undefined) {
            line.style.setProperty("--quote-picture", `url(${JSON.stringify(picture)})`);
        }
        quote_links.push({link, message_id: Number(message_id)});
    }
    return quote_links;
}
