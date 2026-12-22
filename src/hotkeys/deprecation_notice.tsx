// The notice for a keyboard shortcut that Zulip replaced, as
// zulip/zulip's web/src/deprecated_feature_notice.ts (Apache-2.0):
// pressing the old key once shows which key does it now. Each
// notice shows once per browser, as Zulip remembers them in
// localStorage, under the same key, so that a notice seen in the web
// app does not show again here.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {FormDialog} from "../layout/dialog.tsx";
import {load_saved, save} from "../storage/local_storage.ts";

// The replaced shortcuts, by their names in the web app's notices.
export type DeprecatedHotkey = "Shift + C" | "Shift + S";

const replacements: Record<DeprecatedHotkey, string> = {
    "Shift + C": "X",
    "Shift + S": "S",
};

export const SHOWN_NOTICES_STORAGE_KEY = "shown_deprecation_notices";

const shown_notices_schema = z.array(z.string());

function load_shown_notices(): string[] {
    return load_saved(SHOWN_NOTICES_STORAGE_KEY, shown_notices_schema) ?? [];
}

// Notices shown while storage is blocked, which then show once per
// page load.
let shown_this_session: string[] = [];

function mark_shown(key: DeprecatedHotkey): void {
    shown_this_session = [...new Set([...load_shown_notices(), ...shown_this_session, key])];
    save(SHOWN_NOTICES_STORAGE_KEY, shown_this_session);
}

const [notice, set_notice] = createSignal<DeprecatedHotkey | undefined>(undefined);

// Shows the notice for a replaced shortcut, unless it showed before.
export function maybe_show_deprecation_notice(key: DeprecatedHotkey): void {
    if (load_shown_notices().includes(key) || shown_this_session.includes(key)) {
        return;
    }
    mark_shown(key);
    set_notice(key);
}

export function clear_deprecation_notices_for_testing(): void {
    shown_this_session = [];
    set_notice(undefined);
}

function close_notice(): void {
    set_notice(undefined);
}

export function DeprecationNoticeDialog(): JSX.Element {
    return (
        <Show when={notice()} keyed>
            {(hotkey) => (
                <Portal>
                    <FormDialog
                        class="deprecation-notice-dialog"
                        title={$t({defaultMessage: "Deprecation notice"})}
                        submit_label={$t({defaultMessage: "Got it"})}
                        hide_cancel
                        on_close={close_notice}
                    >
                        <p>
                            {$t(
                                {
                                    defaultMessage:
                                        'We\'ve replaced the "{originalHotkey}" hotkey with "{replacementHotkey}" to make this common shortcut easier to trigger.',
                                },
                                {
                                    originalHotkey: hotkey,
                                    replacementHotkey: replacements[hotkey],
                                },
                            )}
                        </p>
                    </FormDialog>
                </Portal>
            )}
        </Show>
    );
}
