// The dialog where a spectator picks the app's language, as
// zulip/zulip's default_language_modal.hbs with
// settings_preferences.ts (Apache-2.0). Users with an account have
// this in their settings.

import "./select_language_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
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
                <div class="select-language-notes">
                    <p>
                        {$t({
                            defaultMessage:
                                "A language is marked as 100% translated only if every string in the web, desktop, and mobile apps is translated, including administrative UI and error messages.",
                        })}
                    </p>
                    <p>
                        {rich_t(
                            {
                                defaultMessage:
                                    "Zulip's translations are contributed by our amazing community of volunteer translators. If you'd like to help, see the <z-link>Zulip translation guidelines</z-link>.",
                            },
                            {
                                "z-link": (chunks) => (
                                    <a
                                        href="https://zulip.readthedocs.io/en/latest/translating/translating.html"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {chunks}
                                    </a>
                                ),
                            },
                        )}
                    </p>
                </div>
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
