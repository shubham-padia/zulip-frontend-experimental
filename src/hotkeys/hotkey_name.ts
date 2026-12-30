// The name of the key combination a keydown event is, adapted from
// zulip/zulip's web/src/hotkey.ts get_keydown_hotkey (Apache-2.0).
// Names follow Zulip's: a letter alone is upper case ("R" is the r
// key), and modifiers are prefixes in the order of "Cmd+Ctrl+Alt+
// Shift+K".

// Characters that need Shift on many keyboard layouts, or that Shift
// turns into another character. Shift is ignored for them.
const ignore_shift_keys = new Set(["*", "+", "=", "-", "/", ":", "<", ">", "?", "@"]);

// As Zulip's KEYDOWN_MAPPINGS, Shift alone changes nothing for these.
const ignore_shift_alone_keys = new Set([
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "Enter",
]);

const named_keys = new Set([
    "Alt",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "Backspace",
    "Control",
    "Delete",
    "End",
    "Enter",
    "Escape",
    "Home",
    "Meta",
    "PageDown",
    "PageUp",
    "Shift",
    "Tab",
]);

// The key a QWERTY keyboard has at a physical key, for layouts whose
// keys type other characters, such as Cyrillic.
const code_to_qwerty_char = new Map<string, string>([
    ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].flatMap((letter): [string, string][] => [
        [`Key${letter}`, letter.toLowerCase()],
        [`Shift+Key${letter}`, letter],
    ]),
    ["BracketLeft", "["],
    ["Equal", "="],
    ["Minus", "-"],
    ["Period", "."],
    ["Quote", "'"],
    ["Shift+Comma", "<"],
    ["Shift+Digit2", "@"],
    ["Shift+Digit8", "*"],
    ["Shift+Equal", "+"],
    ["Shift+Period", ">"],
    ["Shift+Semicolon", ":"],
    ["Shift+Slash", "?"],
    ["Slash", "/"],
    ["Space", " "],
]);

function is_printable_ascii(key: string): boolean {
    return key.length === 1 && key >= " " && key <= "~";
}

export type KeyboardEventKeys = Pick<
    KeyboardEvent,
    "key" | "code" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey"
>;

// Whether a key's name is one of Esc's, as Zulip's KEYDOWN_MAPPINGS,
// where Ctrl+[ is another.
export function is_escape_name(name: string | undefined): boolean {
    return name === "Escape" || name === "Ctrl+[";
}

// Returns undefined for keys that are never shortcuts, such as Cmd
// combinations off a Mac and Ctrl combinations on one, where Cmd
// takes Ctrl's place (except for Ctrl+[).
export function hotkey_name(event: KeyboardEventKeys, is_mac: boolean): string | undefined {
    // Browsers on a Mac report the unshifted key with Cmd+Shift, as
    // "2" for Cmd+Shift+2, so the physical key decides then.
    const mac_cmd_shift = is_mac && event.metaKey && event.shiftKey;
    let key = event.key;
    if (!named_keys.has(key) && (!is_printable_ascii(key) || mac_cmd_shift)) {
        const qwerty_key = code_to_qwerty_char.get(
            `${event.shiftKey ? "Shift+" : ""}${event.code}`,
        );
        if (qwerty_key === undefined) {
            return undefined;
        }
        key = qwerty_key;
    }

    if (is_mac ? event.ctrlKey && key !== "[" : event.metaKey) {
        return undefined;
    }

    // Lower-case letters are named in upper case, so that Caps Lock
    // does not change a shortcut.
    if (/^[a-z]$/.test(key)) {
        key = key.toUpperCase();
    }
    const shift_alone = !event.altKey && !event.ctrlKey && !event.metaKey;
    if (
        event.shiftKey &&
        !ignore_shift_keys.has(key) &&
        !(shift_alone && ignore_shift_alone_keys.has(key))
    ) {
        key = `Shift+${key}`;
    }
    if (event.altKey) {
        key = `Alt+${key}`;
    }
    if (event.ctrlKey) {
        key = `Ctrl+${key}`;
    }
    if (event.metaKey) {
        key = `Cmd+${key}`;
    }
    return key;
}
