// The dialog where a spectator picks the app's language, as
// zulip/zulip's default_language_modal.hbs with
// settings_preferences.ts (Apache-2.0). Users with an account have
// this in their settings.

import "./select_language_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {language_options} from "../settings/language_list.ts";
import {use_app} from "../state/app_context.ts";

import {Dialog, DialogBody} from "./dialog.tsx";
import {close_select_language, is_select_language_open} from "./select_language.ts";

function LanguageDialog(): JSX.Element {
    const {state, actions} = use_app();
    return (
        <Dialog
            class="select-language-dialog"
            title={$t({defaultMessage: "Select language"})}
            on_close={close_select_language}
        >
            <DialogBody>
                <ul class="select-language-list">
                    <For each={language_options()}>
                        {(language) => (
                            <li>
                                <button
                                    type="button"
                                    class="select-language-option"
                                    dir="auto"
                                    lang={language.value}
                                    aria-current={
                                        language.value === state.user_settings.default_language
                                            ? "true"
                                            : undefined
                                    }
                                    onClick={() => {
                                        actions.set_spectator_setting(
                                            "default_language",
                                            language.value,
                                        );
                                        close_select_language();
                                    }}
                                >
                                    {language.label}
                                </button>
                            </li>
                        )}
                    </For>
                </ul>
            </DialogBody>
        </Dialog>
    );
}

export function SelectLanguageDialog(): JSX.Element {
    return (
        <Show when={is_select_language_open()}>
            <LanguageDialog />
        </Show>
    );
}
