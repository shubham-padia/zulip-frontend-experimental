// The banner for a long paste, as zulip/zulip's compose_paste.ts and
// compose_banner.ts (Apache-2.0) show it above the compose box and
// the message edit form: it offers to turn the pasted text into a
// file, and for a very long paste, to paste it at all.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";

import {ComposeBannerRow} from "./compose_banner_row.tsx";
import type {TextSelection} from "./compose_format.ts";
import {long_paste_options, pasted_text_file} from "./compose_long_paste.ts";
import type {PasteConverterContext} from "./compose_paste.ts";
import {do_paste_text} from "./compose_paste.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";

export type LongPaste = {
    show_paste_button: boolean;
    pasted_text: string;
    pasted_html: string;
    // The message before the paste, to go back to when the text
    // becomes a file.
    before: TextSelection;
};

export type LongPasteBanner = {
    current: () => LongPaste | undefined;
    close: () => void;
    text: (paste: LongPaste) => string;
    actions: (paste: LongPaste) => JSX.Element;
    // The banner alone, for a field with no other banners.
    view: () => JSX.Element;
    // For the textarea's events. on_paste may take over the paste.
    on_paste: (event: ClipboardEvent, textarea: HTMLTextAreaElement) => void;
    on_input: () => void;
};

// The paste button of the banner nearest the textarea.
function find_paste_button(textarea: HTMLTextAreaElement): HTMLButtonElement | null {
    for (let element = textarea.parentElement; element !== null; element = element.parentElement) {
        const button = element.querySelector<HTMLButtonElement>(".compose-banner-paste-button");
        if (button !== null) {
            return button;
        }
    }
    return null;
}

export function create_long_paste_banner(options: {
    get_textarea: () => HTMLTextAreaElement | undefined;
    upload_file: (file: File) => void;
    paste_context: () => PasteConverterContext;
}): LongPasteBanner {
    const [current, set_current] = createSignal<LongPaste | undefined>(undefined);
    // Whether input after a long paste is the user's next edit, rather
    // than the paste itself.
    let input_armed = false;

    function close(): void {
        set_current(undefined);
    }

    function convert_to_file(paste: LongPaste): void {
        close();
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            // As Zulip, this undoes the paste only while the message is
            // as the paste left it; any further input closes the banner.
            apply_selection(textarea, paste.before);
        }
        options.upload_file(pasted_text_file(paste.pasted_text));
    }

    function paste_text(paste: LongPaste): void {
        close();
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            do_paste_text(textarea, paste.pasted_html, paste.pasted_text, options.paste_context());
        }
    }

    function text(paste: LongPaste): string {
        return paste.show_paste_button
            ? $t({defaultMessage: "Paste text directly or convert to a file?"})
            : $t({defaultMessage: "Do you want to convert the pasted text into a file?"});
    }

    function actions(paste: LongPaste): JSX.Element {
        return paste.show_paste_button ? (
            <>
                <Button
                    variant="primary"
                    size="small"
                    class="compose-banner-paste-button"
                    onClick={() => {
                        paste_text(paste);
                    }}
                >
                    {$t({defaultMessage: "Paste"})}
                </Button>
                <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                        convert_to_file(paste);
                    }}
                >
                    {$t({defaultMessage: "Convert"})}
                </Button>
            </>
        ) : (
            <Button
                variant="secondary"
                size="small"
                onClick={() => {
                    convert_to_file(paste);
                }}
            >
                {$t({defaultMessage: "Yes, convert"})}
            </Button>
        );
    }

    return {
        current,
        close,
        text,
        actions,
        view: () => (
            <Show when={current()} keyed>
                {(paste) => (
                    <div class="compose-banners">
                        <ComposeBannerRow
                            type="info"
                            kind="long-paste"
                            closable
                            on_close={() => {
                                close();
                                options.get_textarea()?.focus();
                            }}
                            text={text(paste)}
                            actions={actions(paste)}
                        />
                    </div>
                )}
            </Show>
        ),
        on_paste(event, textarea) {
            const transfer = event.clipboardData;
            if (
                transfer === null ||
                transfer.files.length > 0 ||
                textarea.readOnly ||
                textarea.disabled
            ) {
                return;
            }
            const pasted_text = transfer.getData("text");
            const paste_options = long_paste_options(pasted_text);
            if (paste_options === undefined) {
                return;
            }
            set_current({
                ...paste_options,
                pasted_text,
                pasted_html: transfer.getData("text/html"),
                before: textarea_selection(textarea),
            });
            input_armed = false;
            if (paste_options.show_paste_button) {
                event.preventDefault();
            }
            setTimeout(() => {
                input_armed = true;
                if (paste_options.show_paste_button) {
                    find_paste_button(textarea)?.focus({focusVisible: true});
                }
            }, 0);
        },
        on_input() {
            if (input_armed && untrack(current) !== undefined) {
                close();
            }
        },
    };
}
