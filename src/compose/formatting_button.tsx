// A button that formats the selected text of a text field.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {
    BoldIcon,
    BulletedListIcon,
    CodeIcon,
    ItalicIcon,
    LinkLineIcon,
    MathIcon,
    NumberedListIcon,
    QuoteIcon,
    SpoilerIcon,
    StrikethroughIcon,
} from "../icons.tsx";

import type {FormatType} from "./compose_format.ts";

type FormatButton = {
    label: () => string;
    icon: (props: {class: string}) => JSX.Element;
    // The keyboard shortcut, in aria-keyshortcuts syntax with
    // Control, which is Meta on a Mac keyboard.
    shortcut?: string;
};

const format_buttons: Record<FormatType, FormatButton> = {
    bold: {
        label: () => $t({defaultMessage: "Bold"}),
        icon: BoldIcon,
        shortcut: "Control+B",
    },
    italic: {
        label: () => $t({defaultMessage: "Italic"}),
        icon: ItalicIcon,
        shortcut: "Control+I",
    },
    strikethrough: {
        label: () => $t({defaultMessage: "Strikethrough"}),
        icon: StrikethroughIcon,
    },
    link: {
        label: () => $t({defaultMessage: "Link"}),
        icon: LinkLineIcon,
        shortcut: "Control+Shift+L",
    },
    numbered: {label: () => $t({defaultMessage: "Numbered list"}), icon: NumberedListIcon},
    bulleted: {label: () => $t({defaultMessage: "Bulleted list"}), icon: BulletedListIcon},
    quote: {label: () => $t({defaultMessage: "Quote"}), icon: QuoteIcon},
    spoiler: {label: () => $t({defaultMessage: "Spoiler"}), icon: SpoilerIcon},
    code: {
        label: () => $t({defaultMessage: "Code"}),
        icon: CodeIcon,
        shortcut: "Control+Shift+C",
    },
    latex: {label: () => $t({defaultMessage: "Math (LaTeX)"}), icon: MathIcon},
};

function keyboard_shortcut(shortcut: string | undefined, is_mac: boolean): string | undefined {
    return is_mac ? shortcut?.replace("Control", "Meta") : shortcut;
}

// As the web app's tooltip_hotkey_hints, the keys of an
// aria-keyshortcuts value, as "Ctrl Shift L".
function tooltip_hotkey(shortcut: string | undefined): string | undefined {
    return shortcut?.replace("Control", "Ctrl").replaceAll("+", " ");
}

export function FormattingButton(props: {
    type: FormatType;
    is_mac: boolean;
    disabled?: boolean;
    on_format: (type: FormatType) => void;
}): JSX.Element {
    const button = (): FormatButton => format_buttons[props.type];
    return (
        <button
            type="button"
            class="compose-toolbar-button"
            data-format-type={props.type}
            aria-label={button().label()}
            data-tooltip={button().label()}
            data-tooltip-hotkey={tooltip_hotkey(button().shortcut)}
            aria-keyshortcuts={keyboard_shortcut(button().shortcut, props.is_mac)}
            disabled={props.disabled}
            // Keep the textarea's selection, which the format applies to.
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_format(props.type);
            }}
        >
            {button().icon({class: "compose-toolbar-icon"})}
        </button>
    );
}
