// The organization's custom profile fields, as zulip/zulip's
// web/src/settings_profile_fields.ts with its
// profile_field_settings_admin.hbs and admin_profile_field_list.hbs
// templates (Apache-2.0). Administrators reorder fields by dragging
// a row, or with the arrow keys on its handle.

import "./profile_fields.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {EditIcon, GripIcon, PlusIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {
    delete_profile_field,
    reorder_profile_fields,
    update_profile_field,
} from "../api/organization.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, SettingsButton, create_save_status} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {read_user_details} from "./people_data.ts";
import type {ProfileField} from "./profile_field_data.ts";
import {
    MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS,
    can_display_in_profile_summary,
    field_type_name,
    read_profile_fields,
    summary_full_reason,
} from "./profile_field_data.ts";
import {AddProfileFieldDialog, EditProfileFieldDialog, move_item} from "./profile_field_form.tsx";

type FieldDialog = {kind: "add"} | {kind: "edit" | "delete"; field_id: number};

function name_id(field_id: number): string {
    return `profile-field-${field_id}-name`;
}

export function ProfileFieldsSection(): JSX.Element {
    const {state, account} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const server_fields = createMemo(() => read_profile_fields(state.settings_data));
    // The order of a move not yet confirmed by the server's event.
    const [pending_order, set_pending_order] = createSignal<
        {order: number[]; fields: readonly ProfileField[]} | undefined
    >(undefined);
    const fields = createMemo(() => {
        const pending = pending_order();
        const current = server_fields();
        if (pending === undefined || pending.fields !== current) {
            return current;
        }
        return pending.order.flatMap((id) => current.find((field) => field.id === id) ?? []);
    });
    const [dialog, set_dialog] = createSignal<FieldDialog | undefined>(undefined);
    const save_status = create_save_status();
    let dragged: number | undefined;

    const summary_count = createMemo(
        () => fields().filter((field) => field.display_in_profile_summary).length,
    );
    const summary_is_full_for = (field: ProfileField): boolean =>
        !field.display_in_profile_summary &&
        summary_count() >= MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS;
    const move = (from: number, to: number): void => {
        const list = fields();
        if (to < 0 || to >= list.length || from === to) {
            return;
        }
        const order = move_item(list, from, to).map((field) => field.id);
        set_pending_order({order, fields: server_fields()});
        void save_status.run(async () => {
            try {
                await reorder_profile_fields(account, order);
            } catch (error) {
                set_pending_order(undefined);
                throw error;
            }
        });
    };
    const users_with_field = (field_id: number): number => {
        let count = 0;
        for (const [user_id, details] of read_user_details(state.settings_data)) {
            if (
                details.profile_data[String(field_id)] !== undefined &&
                state.users[user_id]?.is_active === true
            ) {
                count += 1;
            }
        }
        return count;
    };
    const field_by_id = (id: number): ProfileField | undefined =>
        fields().find((field) => field.id === id);

    const columns = createMemo(() => [
        {label: $t({defaultMessage: "Label"}), class: "profile-fields-label-column"},
        {label: $t({defaultMessage: "Hint"}), class: "profile-fields-hint-column"},
        {label: $t({defaultMessage: "Type"})},
        ...(is_admin()
            ? [
                  {label: $t({defaultMessage: "Card"}), class: "profile-fields-check-column"},
                  {label: $t({defaultMessage: "Required"}), class: "profile-fields-check-column"},
                  {label: $t({defaultMessage: "Actions"}), class: "settings-actions-column"},
              ]
            : []),
    ]);

    return (
        <div class="profile-fields-section">
            <SettingsListHeader title={$t({defaultMessage: "Custom profile fields"})}>
                <SaveStatusIndicator status={save_status.status()} />
                <Show when={is_admin()}>
                    <SettingsButton
                        variant="quiet"
                        icon={<PlusIcon class="settings-button-icon" />}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    >
                        {$t({defaultMessage: "Add a new profile field"})}
                    </SettingsButton>
                </Show>
            </SettingsListHeader>
            <SettingsTable
                label={$t({defaultMessage: "Custom profile fields"})}
                columns={columns()}
                has_rows={fields().length > 0}
                empty_message={$t({defaultMessage: "No custom profile fields configured."})}
            >
                <For each={fields()}>
                    {(field, index) => (
                        <tr
                            class="settings-table-row profile-fields-row"
                            draggable={is_admin() ? "true" : "false"}
                            onDragStart={() => {
                                dragged = index();
                            }}
                            onDragOver={(event) => {
                                event.preventDefault();
                            }}
                            onDrop={(event) => {
                                event.preventDefault();
                                if (dragged !== undefined) {
                                    move(dragged, index());
                                }
                                dragged = undefined;
                            }}
                        >
                            <td class="settings-table-cell settings-table-cell-wrap profile-fields-label-column">
                                <span class="profile-fields-label">
                                    <Show when={is_admin()}>
                                        <button
                                            type="button"
                                            class="profile-field-move-handle"
                                            aria-label={$t(
                                                {defaultMessage: "Move {name}"},
                                                {name: field.name},
                                            )}
                                            data-tooltip={$t({
                                                defaultMessage:
                                                    "Drag, or use the up and down arrow keys, to reorder",
                                            })}
                                            onKeyDown={(event) => {
                                                if (
                                                    event.key === "ArrowUp" ||
                                                    event.key === "ArrowDown"
                                                ) {
                                                    event.preventDefault();
                                                    const target = event.currentTarget;
                                                    move(
                                                        index(),
                                                        index() +
                                                            (event.key === "ArrowUp" ? -1 : 1),
                                                    );
                                                    queueMicrotask(() => {
                                                        target.focus();
                                                    });
                                                }
                                            }}
                                        >
                                            <GripIcon class="settings-icon-button-icon" />
                                        </button>
                                    </Show>
                                    <span id={name_id(field.id)}>{field.name}</span>
                                </span>
                            </td>
                            <td class="settings-table-cell settings-table-cell-wrap profile-fields-hint-column settings-table-cell-line">
                                {field.hint}
                            </td>
                            <td class="settings-table-cell settings-table-cell-wrap profile-fields-type-column">
                                {field_type_name(state.settings_data, field.type)}
                            </td>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell profile-fields-check-column settings-table-cell-control">
                                    <Show when={can_display_in_profile_summary(field.type)}>
                                        <span
                                            data-tooltip={
                                                summary_is_full_for(field)
                                                    ? summary_full_reason()
                                                    : undefined
                                            }
                                        >
                                            <input
                                                type="checkbox"
                                                class="field-checkbox settings-checkbox-input profile-fields-checkbox"
                                                id={`profile-field-${field.id}-display`}
                                                aria-label={$t({
                                                    defaultMessage: "Display on user card",
                                                })}
                                                aria-labelledby={`profile-field-${field.id}-display ${name_id(field.id)}`}
                                                checked={field.display_in_profile_summary}
                                                disabled={summary_is_full_for(field)}
                                                onChange={(event) => {
                                                    const checked = event.currentTarget.checked;
                                                    void save_status.run(async () => {
                                                        await update_profile_field(
                                                            account,
                                                            field.id,
                                                            {
                                                                display_in_profile_summary: checked,
                                                            },
                                                        );
                                                    });
                                                }}
                                            />
                                        </span>
                                        <label
                                            class="profile-fields-check-label"
                                            for={`profile-field-${field.id}-display`}
                                        >
                                            {$t({defaultMessage: "Card"})}
                                        </label>
                                    </Show>
                                </td>
                                <td class="settings-table-cell profile-fields-check-column settings-table-cell-control">
                                    <input
                                        type="checkbox"
                                        class="field-checkbox settings-checkbox-input profile-fields-checkbox"
                                        id={`profile-field-${field.id}-required`}
                                        aria-label={$t({defaultMessage: "Required"})}
                                        aria-labelledby={`profile-field-${field.id}-required ${name_id(field.id)}`}
                                        checked={field.required}
                                        onChange={(event) => {
                                            const checked = event.currentTarget.checked;
                                            void save_status.run(async () => {
                                                await update_profile_field(account, field.id, {
                                                    required: checked,
                                                });
                                            });
                                        }}
                                    />
                                    <label
                                        class="profile-fields-check-label"
                                        for={`profile-field-${field.id}-required`}
                                    >
                                        {$t({defaultMessage: "Required"})}
                                    </label>
                                </td>
                                <td class="settings-table-cell settings-actions-column">
                                    <span class="settings-row-actions">
                                        <SettingsIconButton
                                            icon={EditIcon}
                                            label={$t({defaultMessage: "Edit"})}
                                            on_click={() => {
                                                set_dialog({kind: "edit", field_id: field.id});
                                            }}
                                        />
                                        <SettingsIconButton
                                            icon={TrashIcon}
                                            intent="danger"
                                            label={$t({defaultMessage: "Delete"})}
                                            on_click={() => {
                                                set_dialog({kind: "delete", field_id: field.id});
                                            }}
                                        />
                                    </span>
                                </td>
                            </Show>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Show when={dialog()}>
                {(current) => {
                    const close = (): void => {
                        set_dialog(undefined);
                    };
                    const field_id = (): number => {
                        const value = current();
                        return value.kind === "add" ? 0 : value.field_id;
                    };
                    return (
                        <Switch>
                            <Match when={current().kind === "add"}>
                                <AddProfileFieldDialog
                                    on_saved={save_status.show_saved}
                                    on_close={close}
                                />
                            </Match>
                            <Match when={current().kind === "edit"}>
                                <EditProfileFieldDialog
                                    field_id={field_id()}
                                    on_saved={save_status.show_saved}
                                    on_close={close}
                                />
                            </Match>
                            <Match when={current().kind === "delete"}>
                                <SettingsDialog
                                    title={$t({defaultMessage: "Delete custom profile field?"})}
                                    submit_label={$t({defaultMessage: "Delete"})}
                                    submit_variant="danger"
                                    on_submit={async () => {
                                        await delete_profile_field(account, field_id());
                                        save_status.show_saved();
                                    }}
                                    on_close={close}
                                >
                                    <p>
                                        {$t_jsx(
                                            users_with_field(field_id()) === 1
                                                ? {
                                                      defaultMessage:
                                                          "This will delete the <b>{profile_field_name}</b> profile field for 1 user.",
                                                  }
                                                : {
                                                      defaultMessage:
                                                          "This will delete the <b>{profile_field_name}</b> profile field for {count} users.",
                                                  },
                                            {
                                                profile_field_name:
                                                    field_by_id(field_id())?.name ?? "",
                                                count: users_with_field(field_id()),
                                                b: bold,
                                            },
                                        )}
                                    </p>
                                </SettingsDialog>
                            </Match>
                        </Switch>
                    );
                }}
            </Show>
        </div>
    );
}
