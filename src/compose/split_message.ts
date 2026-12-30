// Makes two messages of one that is too long.

import {code_point_length} from "../util.ts";

import {content_to_send} from "./compose_validate.ts";

// How far back from the limit to look for a good place.
const SEARCHED_PART = 0.2;

const link_regex = /!?\[[^\n[\]]*\]\([^\s()]*\)/g;

export type SplitMessage = {
    // Where the content is cut.
    position: number;
    // What ends a code block or quote that goes on in the rest, or "".
    ending: string;
    rest: string;
};

export function split_message(content: string, max_message_length: number): SplitMessage {
    const text = content_to_send(content);
    const limit = [...text].slice(0, max_message_length).join("").length;
    const {cut, blocks, ending} = cut_message(text, limit, 0);
    const rest = text.slice(cut);
    return {
        position: content.length - content.replace(/^(\r?\n)+/, "").length + cut,
        ending,
        // Code keeps the spaces at the start of its first line.
        rest:
            blocks.length === 0
                ? rest.trimStart()
                : [...blocks.map(({line}) => line), rest.replace(/^\s*\n/, "")].join("\n"),
    };
}

// Leaves room for what ends the blocks that are open where it cuts.
function cut_message(
    text: string,
    limit: number,
    room_for_ending: number,
): {cut: number; blocks: OpenBlock[]; ending: string} {
    const place = place_to_cut(text, limit - room_for_ending);
    const last_start = open_blocks(text.slice(0, place)).at(-1)?.start ?? 0;
    // Not in the line that begins a block, or right after it.
    const cut =
        last_start > 0 && !text.slice(last_start, place).includes("\n") ? last_start : place;
    const blocks = open_blocks(text.slice(0, cut));
    const ending = blocks
        .map(({fence}) => `\n${fence}`)
        .toReversed()
        .join("");
    return ending.length > room_for_ending
        ? cut_message(text, limit, ending.length)
        : {cut, blocks, ending};
}

// The end of a paragraph, a line or a word before the limit, and not in a
// link, whose name can have spaces.
function place_to_cut(text: string, limit: number): number {
    const link = [...text.matchAll(link_regex)].find(
        (match) => match.index < limit && match.index + match[0].length > limit,
    );
    // A link that alone is too long has to be cut.
    const end = link === undefined || link.index === 0 ? limit : link.index;
    // The character after the limit may be the space that ends the word.
    const fitting = text.slice(0, end + 1);
    const from = Math.floor(end * (1 - SEARCHED_PART));
    return (
        ["\n\n", "\n", " "]
            .map((separator) => fitting.lastIndexOf(separator))
            .find((index) => index >= from && !is_in_link(text, index)) ?? end
    );
}

function is_in_link(text: string, index: number): boolean {
    return [...text.matchAll(link_regex)].some(
        (match) => match.index < index && match.index + match[0].length > index,
    );
}

type OpenBlock = {fence: string; line: string; start: number};

// The code blocks, quotes and other fenced blocks that the text ends in,
// from the outermost. Only quotes and spoilers have others in them.
function open_blocks(text: string): OpenBlock[] {
    const blocks: OpenBlock[] = [];
    for (const match of text.matchAll(/^(`{3,}|~{3,})[^`~\n]*$/gm)) {
        const [line, fence] = match;
        const around = blocks.at(-1);
        if (around !== undefined && line.trimEnd() === around.fence) {
            blocks.pop();
        } else if (around === undefined || /^[`~]+\s*(?:quote|spoiler)\b/.test(around.line)) {
            blocks.push({fence: fence!, line, start: match.index});
        }
    }
    return blocks;
}

export function count_messages(content: string, max_message_length: number): number {
    return Math.ceil(code_point_length(content_to_send(content)) / max_message_length);
}
