// The "Allowed domains" dialog, where owners list the email domains
// new users may join with, as zulip/zulip's settings_realm_domains.ts
// and realm_domains_modal.hbs (Apache-2.0). Each change saves at once;
// realm_domains events update the list.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, onCleanup} from "solid-js";

import {$t} from "../../i18n.ts";
import {focus_submit} from "../../layout/dialog.tsx";
import {use_app} from "../../state/app_context.ts";
import {add_realm_domain, remove_realm_domain, update_realm_domain} from "../api/realm.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsButton, SettingsTextInput} from "../settings_controls.tsx";
import {read_setting, realm_domains_schema} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

type Status = {kind: "success" | "error"; text: string};

// As long as in the web app, so that each change's own status shows.
const STATUS_SHOWN_MS = 3500;

export function RealmDomainsDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const domains = (): {domain: string; allow_subdomains: boolean}[] =>
        read_setting(state.settings_data, "realm_domains", realm_domains_schema) ?? [];
    const [new_domain, set_new_domain] = createSignal("");
    const [new_allow_subdomains, set_new_allow_subdomains] = createSignal(false);
    const [status, set_status] = createSignal<Status>();
    let status_timer: ReturnType<typeof setTimeout> | undefined;
    const show_status = (next: Status): void => {
        clearTimeout(status_timer);
        set_status(next);
        status_timer = setTimeout(() => {
            set_status(undefined);
        }, STATUS_SHOWN_MS);
    };
    onCleanup(() => {
        clearTimeout(status_timer);
    });

    const run = async (request: () => Promise<void>, success: string): Promise<boolean> => {
        try {
            await request();
            show_status({kind: "success", text: success});
            return true;
        } catch (error) {
            show_status({kind: "error", text: error_message(error)});
            return false;
        }
    };

    const add = async (): Promise<void> => {
        const added = await run(
            async () => {
                await add_realm_domain(account, new_domain().trim(), new_allow_subdomains());
            },
            $t({defaultMessage: "Added successfully!"}),
        );
        if (added) {
            set_new_domain("");
            set_new_allow_subdomains(false);
        }
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Allowed domains"})}
            on_open={focus_submit}
            submit_label={$t({defaultMessage: "Close"})}
            single_button
            on_submit={async () => {
                // The dialog's changes are already saved.
            }}
            on_close={props.on_close}
        >
            <SettingsTable
                label={$t({defaultMessage: "Allowed domains"})}
                columns={[
                    {label: $t({defaultMessage: "Domain"})},
                    {label: $t({defaultMessage: "Allow subdomains"})},
                    {label: $t({defaultMessage: "Action"}), class: "realm-domains-action-column"},
                ]}
                has_rows
            >
                <For each={domains()} keyed={(realm_domain) => realm_domain.domain}>
                    {(realm_domain) => {
                        const name_id = createUniqueId();
                        const subdomains_id = createUniqueId();
                        return (
                            <tr class="settings-table-row">
                                <td id={name_id} class="settings-table-cell realm-domain-name">
                                    {realm_domain().domain}
                                </td>
                                <td class="settings-table-cell">
                                    <input
                                        id={subdomains_id}
                                        type="checkbox"
                                        class="field-checkbox settings-checkbox-input"
                                        checked={realm_domain().allow_subdomains}
                                        aria-label={$t({defaultMessage: "Allow subdomains"})}
                                        aria-labelledby={`${subdomains_id} ${name_id}`}
                                        onChange={(event) => {
                                            const allow_subdomains = event.currentTarget.checked;
                                            const {domain} = realm_domain();
                                            void run(
                                                async () => {
                                                    await update_realm_domain(
                                                        account,
                                                        domain,
                                                        allow_subdomains,
                                                    );
                                                },
                                                allow_subdomains
                                                    ? $t(
                                                          {
                                                              defaultMessage:
                                                                  "Update successful: Subdomains allowed for {domain}",
                                                          },
                                                          {domain},
                                                      )
                                                    : $t(
                                                          {
                                                              defaultMessage:
                                                                  "Update successful: Subdomains no longer allowed for {domain}",
                                                          },
                                                          {domain},
                                                      ),
                                            );
                                        }}
                                    />
                                </td>
                                <td class="settings-table-cell">
                                    <SettingsButton
                                        variant="danger"
                                        size="compact"
                                        on_click={() => {
                                            void run(
                                                async () => {
                                                    await remove_realm_domain(
                                                        account,
                                                        realm_domain().domain,
                                                    );
                                                },
                                                $t({defaultMessage: "Deleted successfully!"}),
                                            );
                                        }}
                                    >
                                        {$t({defaultMessage: "Remove"})}
                                    </SettingsButton>
                                </td>
                            </tr>
                        );
                    }}
                </For>
                <tr class="settings-table-row realm-domains-add-row">
                    <td class="settings-table-cell">
                        <SettingsTextInput
                            class="realm-domains-new-domain"
                            value={new_domain()}
                            placeholder="acme.com"
                            label={$t({defaultMessage: "Domain"})}
                            on_input={set_new_domain}
                            on_keydown={(event) => {
                                // Enter adds the domain, rather than
                                // closing the dialog.
                                if (event.key === "Enter" && !event.isComposing) {
                                    event.preventDefault();
                                    void add();
                                }
                            }}
                        />
                    </td>
                    <td class="settings-table-cell">
                        <input
                            type="checkbox"
                            class="field-checkbox settings-checkbox-input"
                            checked={new_allow_subdomains()}
                            aria-label={$t({defaultMessage: "Allow subdomains"})}
                            onChange={(event) => {
                                set_new_allow_subdomains(event.currentTarget.checked);
                            }}
                        />
                    </td>
                    <td class="settings-table-cell">
                        <SettingsButton
                            variant="quiet"
                            size="compact"
                            on_click={() => {
                                void add();
                            }}
                        >
                            {$t({defaultMessage: "Add"})}
                        </SettingsButton>
                    </td>
                </tr>
            </SettingsTable>
            <Show when={status()}>
                {(current) => (
                    <p
                        class={[
                            "realm-domains-status",
                            current().kind === "success"
                                ? "settings-save-status-saved"
                                : "settings-save-status-failed",
                        ]}
                        role="status"
                    >
                        {current().text}
                    </p>
                )}
            </Show>
        </SettingsDialog>
    );
}
