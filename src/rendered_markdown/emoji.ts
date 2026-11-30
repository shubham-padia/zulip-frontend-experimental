// Zulip names a Unicode emoji by its code points in hexadecimal,
// joined by "-", such as "1f44d" or "1f468-200d-1f4bb".
export function emoji_code_to_text(emoji_code: string): string | undefined {
    const parts = emoji_code.split("-");
    if (parts.some((part) => !/^[\da-f]{1,6}$/i.test(part))) {
        return undefined;
    }
    const code_points = parts.map((part) => Number.parseInt(part, 16));
    if (code_points.some((code_point) => code_point > 0x10_ff_ff)) {
        return undefined;
    }
    return String.fromCodePoint(...code_points);
}
