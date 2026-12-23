// Alert words: words and phrases that notify the user as if they were
// mentioned, as zulip/zulip's web/src/alert_words_ui.ts and
// templates/settings/alert_word_settings.hbs (Apache-2.0). The list
// updates live from alert_words events.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {UserError} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {PlusIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {add_alert_words, remove_alert_words} from "../api/personal_lists.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

import {compare_text, create_table_sort} from "./table_sort.ts";

function AddAlertWordDialog(props: {words: readonly string[]; on_close: () => void}): JSX.Element {
    const {account} = use_app();
    const [word, set_word] = createSignal("");
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new alert word"})}
            help_url="/help/dm-mention-alert-notifications#alert-words"
            submit_label={$t({defaultMessage: "Add"})}
            submit_disabled={word().trim() === ""}
            on_close={props.on_close}
            on_submit={async () => {
                const trimmed = word().trim();
                // Alert words are not case sensitive.
                if (
                    props.words.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())
                ) {
                    throw new UserError($t({defaultMessage: "Alert word already exists!"}));
                }
                await add_alert_words(account, [trimmed]);
            }}
        >
            <SettingsField label={$t({defaultMessage: "Alert word"})} for_id="add-alert-word-name">
                <SettingsTextInput
                    id="add-alert-word-name"
                    value={word()}
                    maxlength={100}
                    placeholder={$t({defaultMessage: "Alert word"})}
                    on_input={set_word}
                />
            </SettingsField>
        </SettingsDialog>
    );
}

export function AlertWordsSection(): JSX.Element {
    const {state, account} = use_app();
    const [adding, set_adding] = createSignal(false);
    const [status, set_status] = createSignal<
        {kind: "removed" | "failed"; word: string} | undefined
    >(undefined);
    const sort = create_table_sort<"word">("word");
    const words = createMemo(
        () => read_setting(state.settings_data, "alert_words", z.array(z.string())) ?? [],
    );
    const sorted_words = createMemo(() => sort.sort(words(), {word: compare_text}));

    const remove = async (word: string): Promise<void> => {
        try {
            await remove_alert_words(account, [word]);
            set_status({kind: "removed", word});
        } catch {
            set_status({kind: "failed", word});
        }
    };

    return (
        <div class="settings-personal-list">
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Alert words allow you to be notified as if you were @-mentioned when certain words or phrases are used in Zulip. Alert words are not case sensitive.",
                })}
            </SettingsListIntro>
            <SettingsListHeader title={$t({defaultMessage: "Alert words"})}>
                <SettingsButton
                    variant="quiet"
                    icon={<PlusIcon class="settings-button-icon" />}
                    on_click={() => {
                        set_adding(true);
                    }}
                >
                    {$t({defaultMessage: "Add alert word"})}
                </SettingsButton>
            </SettingsListHeader>
            <Show when={status()} keyed>
                {(current) => (
                    <SettingsBanner variant={current.kind === "removed" ? "success" : "danger"}>
                        {current.kind === "removed"
                            ? $t_jsx(
                                  {
                                      defaultMessage:
                                          "Alert word <b>{alert_word}</b> removed successfully!",
                                  },
                                  {alert_word: current.word, b: bold},
                              )
                            : $t_jsx(
                                  {
                                      defaultMessage:
                                          "Error removing alert word <b>{alert_word}</b>!",
                                  },
                                  {alert_word: current.word, b: bold},
                              )}
                    </SettingsBanner>
                )}
            </Show>
            <SettingsTable
                label={$t({defaultMessage: "Alert words"})}
                columns={[
                    {label: $t({defaultMessage: "Word"}), sort: sort.column("word")},
                    {
                        label: $t({defaultMessage: "Actions"}),
                        class: "settings-table-actions-header",
                    },
                ]}
                has_rows={words().length > 0}
                empty_message={$t({defaultMessage: "There are no current alert words."})}
            >
                <For each={sorted_words()}>
                    {(word) => (
                        <tr class="settings-table-row">
                            <td class="settings-table-cell settings-table-cell-wrap">{word}</td>
                            <td class="settings-table-cell settings-table-actions-cell">
                                <div class="settings-table-actions">
                                    <SettingsIconButton
                                        label={$t({defaultMessage: "Delete"})}
                                        icon={TrashIcon}
                                        intent="danger"
                                        on_click={() => {
                                            void remove(word);
                                        }}
                                    />
                                </div>
                            </td>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Show when={adding()}>
                <AddAlertWordDialog
                    words={words()}
                    on_close={() => {
                        set_adding(false);
                    }}
                />
            </Show>
        </div>
    );
}
