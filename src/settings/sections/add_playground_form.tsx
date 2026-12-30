// The form that adds a code playground, above their list.

import "./org_lists.css";
import "./playground_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {HelpLink} from "../../controls/help_link.tsx";
import {$t} from "../../i18n.ts";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {use_app} from "../../state/app_context.ts";
import {add_playground, read_playgrounds} from "../api/playgrounds.ts";
import {DialogTextField} from "../controls/dialog_text_field.tsx";
import {SettingsTypeaheadInput} from "../controls/settings_typeahead_input.tsx";
import {create_pending_changes} from "../pending_changes.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsButton} from "../settings_controls.tsx";

import {playground_language_suggestions} from "./playground_languages.ts";

export const playground_help_path = "/help/code-blocks#code-playgrounds";

export function AddPlaygroundForm(): JSX.Element {
    const {account, state} = use_app();
    const server_page_url = use_server_page_url();
    const id = createUniqueId();
    // Kept while the user looks at another section.
    const pending = create_pending_changes("new_playground");
    const text_of = (field: "language" | "name" | "url_template"): string =>
        pending.value(field, () => "", z.string());
    const [submitting, set_submitting] = createSignal(false);
    const [status, set_status] = createSignal<
        {kind: "added"} | {kind: "failed"; message: string} | undefined
    >(undefined);
    let status_timer: ReturnType<typeof setTimeout> | undefined;

    const submit = async (): Promise<void> => {
        set_submitting(true);
        set_status(undefined);
        clearTimeout(status_timer);
        try {
            await add_playground(account, {
                name: text_of("name"),
                pygments_language: text_of("language"),
                url_template: text_of("url_template"),
            });
            pending.discard();
            set_status({kind: "added"});
            // As the web app, the success note goes after 3 seconds.
            status_timer = setTimeout(() => {
                set_status(undefined);
            }, 3000);
        } catch (error) {
            set_status({kind: "failed", message: error_message(error)});
        } finally {
            set_submitting(false);
        }
    };

    return (
        <form
            class="playground-add-form"
            onSubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <div class="playground-add-form-header">
                <h3 class="playground-add-form-title">
                    {$t({defaultMessage: "Add a new code playground"})}
                </h3>
                <HelpLink url={server_page_url(playground_help_path)} />
            </div>
            <div class="playground-add-form-body">
                <Show when={status()}>
                    {(current) => (
                        <p
                            class={[
                                "playground-add-form-status",
                                {
                                    "playground-add-form-status-failed":
                                        current().kind === "failed",
                                },
                            ]}
                            role="status"
                        >
                            {(() => {
                                const value = current();
                                return value.kind === "failed"
                                    ? $t(
                                          {defaultMessage: "Failed: {error}"},
                                          {error: value.message},
                                      )
                                    : $t({defaultMessage: "Custom playground added!"});
                            })()}
                        </p>
                    )}
                </Show>
                <div class="playground-add-form-row">
                    <div class="playground-add-form-field">
                        <label class="org-list-dialog-label" for={`${id}-language`}>
                            {$t({defaultMessage: "Language"})}
                        </label>
                        <SettingsTypeaheadInput
                            id={`${id}-language`}
                            class="org-list-dialog-input"
                            placeholder="Rust"
                            value={text_of("language")}
                            list_label={$t({defaultMessage: "Language"})}
                            get_suggestions={(query) =>
                                playground_language_suggestions(
                                    query,
                                    read_playgrounds(state.settings_data).map(
                                        (playground) => playground.pygments_language,
                                    ),
                                )
                            }
                            on_input={(value) => {
                                pending.set("language", value, "");
                            }}
                        />
                    </div>
                    <div class="playground-add-form-field">
                        <DialogTextField
                            label={$t({defaultMessage: "Name"})}
                            value={text_of("name")}
                            placeholder="Rust playground"
                            on_input={(value) => {
                                pending.set("name", value, "");
                            }}
                        />
                    </div>
                </div>
                <DialogTextField
                    monospace
                    label={$t({defaultMessage: "URL template"})}
                    value={text_of("url_template")}
                    placeholder="https://play.rust-lang.org/?code={code}"
                    on_input={(value) => {
                        pending.set("url_template", value, "");
                    }}
                />
                <SettingsButton
                    variant="quiet"
                    type="submit"
                    class="playground-add-form-submit"
                    busy={submitting()}
                >
                    {$t({defaultMessage: "Add code playground"})}
                </SettingsButton>
            </div>
        </form>
    );
}
