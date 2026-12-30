// How a file stands in the field of a message: as its name with room
// around it, where the field shows a chip. A textarea holds only plain
// text, so the chip is drawn over that part of it (message_layer.tsx).
// The message itself has the file's Markdown there.

import type {TextSelection} from "./compose_format.ts";

// Neither breaks a line, so a token stays on one.
const JOINER = "\u{2060}";
const PADDING = "\u{A0}";
// For the spaces in a name: a space that doesn't break either, and that
// the padding can be told from.
const NAME_SPACE = "\u{202F}";

// The room for the chip's icon at its start and its button at its end.
const ICON_PADDING = 7;
const BUTTON_PADDING = 8;
// Spaces in the font of messages are narrower than in the app's font, which
// the room is made for.
const NARROW_SPACES_FACTOR = 1.25;
const MIN_TEXT_PADDING = 14;

// How wide letters and spaces are on average, in em.
const LETTER_WIDTH = 0.56;
const SPACE_WIDTH = 0.28;

const token_regex = /\u{2060}\u{A0}+([^\u{A0}\n]+)(\u{A0}+)\u{2060}/gu;

// How many letters fit on a line of a phone with the rest of the chip, in a
// new message and in one that is edited, whose lines are shorter.
export const MAX_LABEL_WIDTH = 24;
export const MAX_EDITED_LABEL_WIDTH = 18;
const LABEL_END_WIDTH = 9;
// A label always has its end, and the sign for what is cut.
const MIN_LABEL_WIDTH = LABEL_END_WIDTH + 1;

// Letters and numbers of scripts that break lines only at spaces.
const unbroken_letters =
    /^(?![\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}])[\p{L}\p{N}]\p{M}*$/u;
const wide_letters =
    /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{Emoji_Presentation}]/u;

// Whether a chip has room for a text behind the file's name.
export type FileToken = {start: number; end: number; label: string; has_text_room: boolean};

function letters_of(text: string): string[] {
    return Array.from(new Intl.Segmenter().segment(text), ({segment}) => segment);
}

function letter_width(letter: string): number {
    if (wide_letters.test(letter) || /[MW@]/.test(letter)) {
        return 2;
    }
    if (/[mw]/.test(letter)) {
        return 1.5;
    }
    return /\p{Lu}/u.test(letter) ? 1.2 : 1;
}

function text_width(text: string): number {
    return letters_of(text).reduce((width, letter) => width + letter_width(letter), 0);
}

// The letters at the start of a list that fit in a width.
function fitting(letters: string[], max_width: number): string[] {
    let width = 0;
    const end = letters.findIndex((letter) => {
        width += letter_width(letter);
        return width > max_width;
    });
    return end === -1 ? letters : letters.slice(0, end);
}

// A long name is cut in its middle, as its end says what kind of file it
// is.
function shorten(name: string, max_width: number): string {
    if (text_width(name) <= max_width) {
        return name;
    }
    const letters = letters_of(name);
    const end = fitting(letters.toReversed(), LABEL_END_WIDTH).toReversed();
    const start = fitting(letters, max_width - LABEL_END_WIDTH - 1);
    return `${start.join("").trimEnd()}…${end.join("").trimStart()}`;
}

// How many letters of a label fit on a line, whose width is in em.
export function label_width_for_line(line_width: number): number {
    const letters = (line_width - (ICON_PADDING + BUTTON_PADDING) * SPACE_WIDTH) / LETTER_WIDTH;
    return Math.max(MIN_LABEL_WIDTH, letters);
}

// What a chip calls its file, which no other file in the text is called.
export function file_label(
    filename: string,
    max_width: number,
    is_taken: (label: string) => boolean,
): string {
    const name = filename.replaceAll(/[\s\u{2060}]+/gu, " ").trim() || "?";
    let label = shorten(name, max_width);
    for (let count = 2; is_taken(label); count += 1) {
        const number = ` (${count})`;
        label = shorten(name, max_width - number.length) + number;
    }
    return label;
}

// The padding that makes room for a text behind the name, such as how
// much of the file is uploaded.
export function text_padding(text: string): number {
    return Math.ceil(text_width(text) * 1.45) + 2;
}

export function file_token(
    label: string,
    {
        extra_padding = 0,
        has_narrow_spaces = false,
        // The width of the field's lines in em. A chip that is too wide for
        // one goes without the text.
        line_width = Infinity,
    } = {},
): string {
    const width =
        text_width(label) * LETTER_WIDTH +
        (ICON_PADDING + BUTTON_PADDING + extra_padding) * SPACE_WIDTH;
    const text_room = width > line_width ? 0 : extra_padding;
    const padding = (count: number): string =>
        PADDING.repeat(has_narrow_spaces ? Math.ceil(count * NARROW_SPACES_FACTOR) : count);
    let name = "";
    let previous = "";
    for (const written of letters_of(label)) {
        const letter = written === " " ? NAME_SPACE : written;
        const is_unbroken = unbroken_letters.test(previous) && unbroken_letters.test(letter);
        name += previous === "" || is_unbroken ? letter : JOINER + letter;
        previous = letter;
    }
    return JOINER + padding(ICON_PADDING) + name + padding(BUTTON_PADDING + text_room) + JOINER;
}

export function find_file_tokens(text: string): FileToken[] {
    return Array.from(text.matchAll(token_regex), (match) => ({
        start: match.index,
        end: match.index + match[0].length,
        label: match[1]!.replaceAll(JOINER, "").replaceAll(NAME_SPACE, " "),
        has_text_room: match[2]!.length >= MIN_TEXT_PADDING,
    }));
}

// Where the text after a file begins that leaves nothing in the message: a
// line that it has for itself goes, too.
function end_without_file(text: string, {start, end}: FileToken): number {
    const is_line = (start === 0 || text[start - 1] === "\n") && text[end] === "\n";
    return is_line ? end + 1 : end;
}

// The files with what the message has instead of them.
export function file_contents(
    text: string,
    markdown: (label: string) => string,
): {start: number; end: number; content: string}[] {
    return find_file_tokens(text).map((token) => {
        const content = markdown(token.label);
        const end = content === "" ? end_without_file(text, token) : token.end;
        return {start: token.start, end, content};
    });
}

// The text without a file, and without the line that it had for itself.
export function without_file(text: string, token: FileToken): TextSelection {
    return {
        text: text.slice(0, token.start) + text.slice(end_without_file(text, token)),
        start: token.start,
        end: token.start,
    };
}

// Replaces each token, keeping the selection where it was in the text
// around them.
export function replace_file_tokens(
    input: TextSelection,
    replacement: (token: FileToken) => string,
): TextSelection {
    let {start, end} = input;
    let text = "";
    let copied_to = 0;
    for (const token of find_file_tokens(input.text)) {
        const new_text = replacement(token);
        const change = new_text.length - (token.end - token.start);
        const shift = (position: number): number => {
            if (position >= token.end) {
                return change;
            }
            // In the token, to its start.
            return Math.min(0, token.start - position);
        };
        start += shift(input.start);
        end += shift(input.end);
        text += input.text.slice(copied_to, token.start) + new_text;
        copied_to = token.end;
    }
    return {text: text + input.text.slice(copied_to), start, end};
}

// Text as the message has it.
export function expand_file_tokens(text: string, markdown: (label: string) => string): string {
    let expanded = "";
    let copied_to = 0;
    for (const {start, end, content} of file_contents(text, markdown)) {
        expanded += text.slice(copied_to, start) + content;
        copied_to = end;
    }
    return expanded + text.slice(copied_to);
}

// The selection with no end inside a token: a cursor goes on to the
// token's other side, in the direction that it moves, and a selection takes
// the whole token, or with the keyboard gives it up again.
export function selection_around_tokens(
    input: TextSelection,
    before: {start: number; end: number},
    is_keyboard: boolean,
): {start: number; end: number} {
    let {start, end} = input;
    for (const token of find_file_tokens(input.text)) {
        const is_inside = (position: number): boolean =>
            position > token.start && position < token.end;
        if (input.start === input.end) {
            if (is_inside(start)) {
                const is_nearer_to_end = start - token.start > token.end - start;
                const to_end =
                    before.start === token.start ||
                    (before.start !== token.end && is_nearer_to_end);
                start = to_end ? token.end : token.start;
                end = start;
            }
            continue;
        }
        if (is_inside(start)) {
            start = is_keyboard && before.start <= token.start ? token.end : token.start;
        }
        if (is_inside(end)) {
            end = is_keyboard && before.end >= token.end ? token.start : token.end;
        }
    }
    return {start, end: Math.max(start, end)};
}

// Whether an edit left part of a token. The user's own text can have
// joiners, too.
export function breaks_token(
    before: string,
    after: string,
    is_file: (label: string) => boolean,
): boolean {
    const count_joiners = (text: string): number =>
        replace_file_tokens({text, start: 0, end: 0}, ({label}) =>
            is_file(label) ? "" : JOINER,
        ).text.split(JOINER).length;
    return count_joiners(after) > count_joiners(before);
}

// An edit that changed part of a token, such as deleting a word, takes
// all of it. Returns undefined where the tokens are whole.
export function without_broken_tokens(
    before: string,
    after: string,
    options: {
        // The part of the text before that the edit replaced.
        edit: {start: number; end: number; text: string};
        is_file: (label: string) => boolean;
    },
): TextSelection | undefined {
    if (!breaks_token(before, after, options.is_file)) {
        return undefined;
    }
    const {edit} = options;
    const broken = find_file_tokens(before).filter(
        (token) => edit.start < token.end && edit.end > token.start,
    );
    if (broken.length === 0) {
        return undefined;
    }
    const start = Math.min(edit.start, broken[0]!.start);
    const end = Math.max(edit.end, broken.at(-1)!.end);
    const cursor = start + edit.text.length;
    return {
        text: before.slice(0, start) + edit.text + before.slice(end),
        start: cursor,
        end: cursor,
    };
}
