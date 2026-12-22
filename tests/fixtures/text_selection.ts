import type {TextSelection} from "../../src/compose/compose_format.ts";

// Writes a selection as text with the selection in «», or a single
// | for a cursor.
export function show_selection(selection: TextSelection): string {
    const {text, start, end} = selection;
    if (start === end) {
        return `${text.slice(0, start)}|${text.slice(start)}`;
    }
    return `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`;
}

export function parse_selection(marked: string): TextSelection {
    const cursor = marked.indexOf("|");
    if (cursor !== -1) {
        return {text: marked.replace("|", ""), start: cursor, end: cursor};
    }
    const start = marked.indexOf("«");
    const end = marked.indexOf("»") - 1;
    return {text: marked.replace("«", "").replace("»", ""), start, end};
}
