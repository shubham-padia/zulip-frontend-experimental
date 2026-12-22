// The user groups overlay's form to create a group, at "#groups/new",
// as the web app's user_group_create.ts: a name, a description and
// the group's permissions, then its members. It opens the new group
// once the server's event adds it.

import type {JSX} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {
    can_be_subgroup,
    default_setting_value,
    get_group_by_name,
    get_tab_groups,
} from "./browse_groups.ts";
import type {GroupPermissionValues} from "./group_permission_fields.tsx";
import {GroupPermissionFields} from "./group_permission_fields.tsx";
import {can_manage_user_group, group_setting_configs} from "./group_permissions.ts";
import {max_user_group_name_length} from "./group_settings.tsx";
import {group_edit_hash, groups_tab_hash} from "./groups_route.ts";
import {MemberPillInput} from "./member_pill_input.tsx";

type Step = "settings" | "members";

function RenameGroupDialog(props: {group: UserGroup; on_close: () => void}): JSX.Element {
    const {actions} = use_app();
    const input_id = createUniqueId();
    const [name, set_name] = createSignal(untrack(() => props.group.name));
    return (
        <SettingsDialog
            title={$t(
                {defaultMessage: "Rename {group_name} (deactivated)"},
                {group_name: props.group.name},
            )}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={name().trim() === "" || name().trim() === props.group.name}
            on_submit={async () => actions.update_user_group(props.group.id, {name: name().trim()})}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "User group name"})} for_id={input_id}>
                <input
                    id={input_id}
                    class="settings-text-input"
                    type="text"
                    autocomplete="off"
                    maxlength={max_user_group_name_length}
                    value={name()}
                    onInput={(event) => {
                        set_name(event.currentTarget.value);
                    }}
                />
            </SettingsField>
        </SettingsDialog>
    );
}

export function CreateGroupForm(): JSX.Element {
    const {state, actions} = use_app();
    const name_id = createUniqueId();
    const name_error_id = createUniqueId();
    const description_id = createUniqueId();
    const members_id = createUniqueId();
    const [step, set_step] = createSignal<Step>("settings");
    const [name, set_name] = createSignal("");
    const [description, set_description] = createSignal("");
    const default_value = (setting: GroupPermissionSetting): GroupSettingValue =>
        default_setting_value(state, group_setting_configs[setting].default_group_name);
    const [permissions, set_permissions] = create_form_value<GroupPermissionValues>(() => ({
        can_manage_group: default_value("can_manage_group"),
        can_mention_group: default_value("can_mention_group"),
        can_add_members_group: default_value("can_add_members_group"),
        can_remove_members_group: default_value("can_remove_members_group"),
        can_join_group: default_value("can_join_group"),
        can_leave_group: default_value("can_leave_group"),
    }));
    // The user is a member of the new group by default, as in the web
    // app.
    const [members, set_members] = create_form_value<MemberSelection>(() => ({
        user_ids: [state.current_user_id],
        group_ids: [],
    }));
    const [show_empty_error, set_show_empty_error] = createSignal(false);
    const [members_error, set_members_error] = createSignal<string>();
    const [request_error, set_request_error] = createSignal<string>();
    const [creating_name, set_creating_name] = createSignal<string>();

    const conflicting_group = createMemo((): UserGroup | undefined =>
        creating_name() === undefined ? get_group_by_name(state, name().trim()) : undefined,
    );
    const name_error = (): string | undefined => {
        const trimmed = name().trim();
        if (trimmed === "") {
            return show_empty_error()
                ? $t({defaultMessage: "Please enter a name for the group."})
                : undefined;
        }
        const conflict = conflicting_group();
        if (conflict === undefined) {
            return undefined;
        }
        return conflict.deactivated
            ? $t({
                  defaultMessage: "A deactivated user group with this name already exists.",
              })
            : $t({defaultMessage: "A user group with this name already exists."});
    };
    // A deactivated group that has the name and that the user may
    // rename, to free it.
    const renamable_group = (): UserGroup | undefined => {
        const conflict = conflicting_group();
        return conflict?.deactivated === true && can_manage_user_group(state, conflict)
            ? conflict
            : undefined;
    };
    const [renaming, set_renaming] = createSignal<UserGroup>();
    const subgroup_candidates = createMemo(() =>
        [...get_tab_groups(state, "roles"), ...get_tab_groups(state, "all")].filter((group) =>
            can_be_subgroup(state, group, undefined),
        ),
    );

    let name_input: HTMLInputElement | undefined;
    onSettled(() => {
        name_input?.focus();
    });

    createEffect(
        () => {
            const created = creating_name();
            const group = created === undefined ? undefined : get_group_by_name(state, created);
            return group === undefined ? undefined : group_edit_hash(group);
        },
        (hash) => {
            if (hash !== undefined) {
                window.location.hash = hash;
            }
        },
    );

    // Whether the name is fine, after showing why not.
    function check_name(): boolean {
        if (name().trim() === "") {
            set_show_empty_error(true);
        } else if (name_error() === undefined) {
            return true;
        }
        set_step("settings");
        name_input?.focus();
        return false;
    }

    async function submit(): Promise<void> {
        if (!check_name()) {
            return;
        }
        const {user_ids, group_ids} = members();
        if (user_ids.length + group_ids.length === 0) {
            set_members_error(
                $t({defaultMessage: "You cannot create a user group with no members."}),
            );
            return;
        }
        const trimmed = name().trim();
        set_request_error(undefined);
        set_creating_name(trimmed);
        try {
            await actions.create_user_group({
                name: trimmed,
                description: description().trim(),
                members: user_ids,
                subgroups: group_ids,
                permissions: permissions(),
            });
        } catch (error) {
            set_creating_name(undefined);
            set_request_error(error_text(error));
        }
    }

    return (
        <>
            <form
                class="create-channel-form create-group-form"
                novalidate
                onSubmit={(event) => {
                    event.preventDefault();
                    if (step() === "settings") {
                        if (check_name()) {
                            set_step("members");
                        }
                    } else {
                        void submit();
                    }
                }}
            >
                <div class="create-channel-fields">
                    <Show
                        when={step() === "members"}
                        fallback={
                            <>
                                <div class="create-channel-field">
                                    <label class="create-channel-label" for={name_id}>
                                        {$t({defaultMessage: "User group name"})}
                                    </label>
                                    <input
                                        ref={(element) => {
                                            name_input = element;
                                        }}
                                        id={name_id}
                                        class="create-channel-input"
                                        type="text"
                                        autocomplete="off"
                                        maxlength={max_user_group_name_length}
                                        value={name()}
                                        aria-invalid={
                                            name_error() === undefined ? undefined : "true"
                                        }
                                        aria-describedby={
                                            name_error() === undefined ? undefined : name_error_id
                                        }
                                        onInput={(event) => {
                                            set_name(event.currentTarget.value);
                                            set_show_empty_error(false);
                                        }}
                                    />
                                    <Show when={name_error()}>
                                        {(message) => (
                                            <p id={name_error_id} class="create-channel-error">
                                                {message()}
                                            </p>
                                        )}
                                    </Show>
                                    <Show when={renamable_group()}>
                                        {(group) => (
                                            <button
                                                type="button"
                                                class="create-group-rename"
                                                onClick={() => {
                                                    set_renaming(group());
                                                }}
                                            >
                                                {$t({
                                                    defaultMessage: "Rename deactivated user group",
                                                })}
                                            </button>
                                        )}
                                    </Show>
                                </div>
                                <div class="create-channel-field">
                                    <label class="create-channel-label" for={description_id}>
                                        {$t({defaultMessage: "User group description"})}
                                    </label>
                                    <input
                                        id={description_id}
                                        class="create-channel-input"
                                        type="text"
                                        autocomplete="off"
                                        value={description()}
                                        onInput={(event) => {
                                            set_description(event.currentTarget.value);
                                        }}
                                    />
                                </div>
                                <section class="group-settings-permissions">
                                    <h4 class="group-settings-subtitle">
                                        {$t({defaultMessage: "Group permissions"})}
                                    </h4>
                                    <GroupPermissionFields
                                        values={permissions()}
                                        on_change={(setting, value) => {
                                            set_permissions((current) => ({
                                                ...current,
                                                [setting]: value,
                                            }));
                                        }}
                                    />
                                </section>
                            </>
                        }
                    >
                        <div class="create-channel-field">
                            <label class="create-channel-label" for={members_id}>
                                {$t({defaultMessage: "Choose members"})}
                            </label>
                            <MemberPillInput
                                id={members_id}
                                selection={members()}
                                on_change={(selection) => {
                                    set_members(selection);
                                    set_members_error(undefined);
                                }}
                                groups={subgroup_candidates()}
                                placeholder={$t({defaultMessage: "Add users or groups"})}
                                label={$t({defaultMessage: "Members"})}
                            />
                            <Show when={members_error()}>
                                {(message) => <p class="create-channel-error">{message()}</p>}
                            </Show>
                        </div>
                    </Show>
                </div>
                <Show when={request_error()}>
                    {(message) => (
                        <p class="create-channel-error create-channel-request-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="create-channel-actions">
                    <Show when={step() === "members"}>
                        <button
                            type="button"
                            class="create-channel-cancel create-group-back"
                            onClick={() => {
                                set_step("settings");
                            }}
                        >
                            {$t({defaultMessage: "Back to settings"})}
                        </button>
                    </Show>
                    <a class="create-channel-cancel" href={groups_tab_hash("your")}>
                        {$t({defaultMessage: "Cancel"})}
                    </a>
                    <button
                        type="submit"
                        class="create-channel-submit"
                        disabled={creating_name() !== undefined}
                        aria-busy={creating_name() === undefined ? undefined : "true"}
                    >
                        <Show
                            when={step() === "members"}
                            fallback={$t({defaultMessage: "Continue to add members"})}
                        >
                            {creating_name() === undefined
                                ? $t({defaultMessage: "Create"})
                                : $t({defaultMessage: "Creating…"})}
                        </Show>
                    </button>
                </div>
            </form>
            {/* Outside the form, for its own form not to submit this one. */}
            <Show when={renaming()}>
                {(group) => (
                    <RenameGroupDialog
                        group={group()}
                        on_close={() => {
                            set_renaming(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
