// The user groups overlay's form to create a group, at "#groups/new",
// as the web app's user_group_create.ts: a name, a description and
// the group's permissions, then its members. It opens the new group
// once the server's event adds it.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {GroupSettingValue} from "../state/types.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {
    can_be_subgroup,
    default_setting_value,
    get_group_by_name,
    get_tab_groups,
} from "./browse_groups.ts";
import type {GroupPermissionValues} from "./group_permission_fields.tsx";
import {GroupPermissionFields} from "./group_permission_fields.tsx";
import {group_setting_configs} from "./group_permissions.ts";
import {error_text, max_user_group_name_length} from "./group_settings.tsx";
import {group_edit_hash, groups_tab_hash} from "./groups_route.ts";
import {MemberPillInput} from "./member_pill_input.tsx";

type Step = "settings" | "members";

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
    const [permissions, set_permissions] = createSignal<GroupPermissionValues>({
        can_manage_group: default_value("can_manage_group"),
        can_mention_group: default_value("can_mention_group"),
        can_add_members_group: default_value("can_add_members_group"),
        can_remove_members_group: default_value("can_remove_members_group"),
        can_join_group: default_value("can_join_group"),
        can_leave_group: default_value("can_leave_group"),
    });
    // The user is a member of the new group by default, as in the web
    // app.
    const [members, set_members] = createSignal<MemberSelection>({
        user_ids: [state.current_user_id],
        group_ids: [],
    });
    const [show_empty_error, set_show_empty_error] = createSignal(false);
    const [members_error, set_members_error] = createSignal<string>();
    const [request_error, set_request_error] = createSignal<string>();
    const [creating_name, set_creating_name] = createSignal<string>();

    const name_error = (): string | undefined => {
        const trimmed = name().trim();
        if (trimmed === "") {
            return show_empty_error()
                ? $t({defaultMessage: "Please enter a name for the group."})
                : undefined;
        }
        if (creating_name() === undefined && get_group_by_name(state, trimmed) !== undefined) {
            return $t({defaultMessage: "A user group with this name already exists."});
        }
        return undefined;
    };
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
            return created === undefined ? undefined : get_group_by_name(state, created);
        },
        (group) => {
            if (group !== undefined) {
                window.location.hash = group_edit_hash(group);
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
                                    aria-invalid={name_error() === undefined ? undefined : "true"}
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
    );
}
