// Link previews, which the server marks with Zulip's legacy class
// names, get this client's kebab-case ones.

const EMBED_CLASSES = [
    ["message_embed", "message-embed"],
    ["message_embed_image", "message-embed-image"],
    ["message_embed_title", "message-embed-title"],
    ["message_embed_description", "message-embed-description"],
] as const;

export function process_embeds(content: DocumentFragment): void {
    for (const [legacy_class, new_class] of EMBED_CLASSES) {
        for (const element of content.querySelectorAll(`.${legacy_class}`)) {
            element.classList.replace(legacy_class, new_class);
        }
    }
    for (const title of content.querySelectorAll(".message-embed-title")) {
        const link = title.querySelector("a");
        const container = title.closest<HTMLElement>(".data-container");
        if (link !== null && link.hostname !== "" && container !== null) {
            container.dataset["site"] = link.hostname.replace(/^www\./, "");
        }
    }
}
