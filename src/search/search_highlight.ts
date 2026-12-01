// The server's search highlights. For a search, GET /messages and
// GET /messages/matches_narrow send each message's content and topic
// as HTML in which <span class="highlight"> wraps each match.

export type HighlightedPart = {text: string; highlight: boolean};

// A topic's text, split into the parts the server highlighted. Only
// the text and the highlights are kept, so the topic shows as text
// whatever else the HTML holds.
export function highlighted_topic_parts(match_subject: string): HighlightedPart[] {
    const html = new DOMParser().parseFromString(match_subject, "text/html");
    const parts: HighlightedPart[] = [];
    function add(text: string, highlight: boolean): void {
        if (text === "") {
            return;
        }
        const last = parts.at(-1);
        if (last?.highlight === highlight) {
            last.text += text;
        } else {
            parts.push({text, highlight});
        }
    }
    function walk(node: Node, highlight: boolean): void {
        for (const child of node.childNodes) {
            if (child instanceof Text) {
                add(child.data, highlight);
            } else if (child instanceof Element) {
                walk(child, highlight || child.classList.contains("highlight"));
            }
        }
    }
    walk(html.body, false);
    return parts;
}
