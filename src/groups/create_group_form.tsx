// The user groups overlay's form to create a group, at "#groups/new",
// as the web app's user_group_create.ts: a name, a description and
// the group's permissions, then its members. It opens the new group
// once the server's event adds it.

import "../controls/field.css";
import "../controls/text_link.css";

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
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {load_subscribers_of_channels} from "../settings/group_pills.ts";
import {subscriber_fetch_failure} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";
import {get_user_group_from_name} from "../state/user_groups.ts";

import type {ChosenMembers} from "./browse_groups.ts";
import {default_setting_value} from "./browse_groups.ts";
import {CreateGroupMembers, chosen_member_ids} from "./create_group_members.tsx";
import {EditGroupDialog, max_user_group_name_length} from "./edit_group_dialog.tsx";
import type {GroupPermissionValues} from "./group_permission_fields.tsx";
import {GroupPermissionFields} from "./group_permission_fields.tsx";
import {can_manage_user_group} from "./group_permissions.ts";
import {group_edit_hash, groups_tab_hash} from "./groups_route.ts";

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
        default_setting_value(
            state,
            get_group_permission_setting_config(setting, "group", state)?.default_group_name,
        );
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
    const [members, set_members] = create_form_value<ChosenMembers>(() => ({
        selection: {user_ids: [state.current_user_id], group_ids: [], channel_ids: []},
        removed_user_ids: [],
        removed_group_ids: [],
    }));
    const texts = create_picker_texts();
    const [show_empty_error, set_show_empty_error] = createSignal(false);
    const [members_error, set_members_error] = createSignal<string>();
    const [request_error, set_request_error] = createSignal<string>();
    const [creating_name, set_creating_name] = createSignal<string>();

    const conflicting_group = createMemo((): UserGroup | undefined =>
        creating_name() === undefined ? get_user_group_from_name(name().trim(), state) : undefined,
    );
    const name_error = (): string | undefined => {
        const trimmed = name().trim();
        if (trimmed === "") {
            return show_empty_error()
                ? $t({defaultMessage: "Choose a name for the new user group."})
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
    let name_input: HTMLInputElement | undefined;
    // The first field of each step has focus.
    function focus_step(): void {
        const field =
            untrack(step) === "settings"
                ? name_input
                : document.querySelector<HTMLElement>(`#${CSS.escape(members_id)}`);
        field?.focus();
    }
    onSettled(focus_step);
    createEffect(step, focus_step, {defer: true});

    createEffect(
        () => {
            const created = creating_name();
            const group =
                created === undefined ? undefined : get_user_group_from_name(created, state);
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

    const [is_loading_members, set_is_loading_members] = createSignal(false);
    const is_busy = (): boolean => is_loading_members() || creating_name() !== undefined;
    let is_closed = false;
    onSettled(() => () => {
        is_closed = true;
    });

    // The group must not be created without those that a channel's
    // pill still stands for. Whether it may be created now.
    async function load_members(channel_ids: number[]): Promise<boolean> {
        set_is_loading_members(true);
        const failed_channel = await load_subscribers_of_channels(channel_ids, state, actions);
        set_is_loading_members(false);
        if (failed_channel !== undefined && !is_closed) {
            set_members_error(subscriber_fetch_failure(failed_channel));
        }
        return failed_channel === undefined && !is_closed;
    }

    async function submit(): Promise<void> {
        if (!check_name()) {
            return;
        }
        const {channel_ids = []} = members().selection;
        if (channel_ids.length > 0 && !(await load_members(channel_ids))) {
            return;
        }
        const {user_ids, group_ids} = chosen_member_ids(members(), state);
        if (user_ids.length + group_ids.length === 0) {
            set_members_error(
                $t({
                    defaultMessage: "You cannot create a user group with no members or subgroups.",
                }),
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
            set_request_error(
                error_text(error, $t({defaultMessage: "Error creating user group."})),
            );
        }
    }

    return (
        <>
            <form
                class="create-channel-form create-group-form"
                novalidate
                onSubmit={(event) => {
                    event.preventDefault();
                    // The input that has text shows that it is invalid.
                    if (texts.any()) {
                        return;
                    }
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
                                        class="field-input"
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
                                                class="text-link create-group-rename"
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
                                        class="field-input"
                                        type="text"
                                        autocomplete="off"
                                        value={description()}
                                        onInput={(event) => {
                                            set_description(event.currentTarget.value);
                                        }}
                                    />
                                </div>
                                <section class="create-channel-permission-section">
                                    <h4 class="create-group-subtitle">
                                        {$t({defaultMessage: "Group permissions"})}
                                    </h4>
                                    <GroupPermissionFields
                                        values={permissions()}
                                        on_text_change={(setting, has_text) => {
                                            texts.on_text_change(setting)(has_text);
                                        }}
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
                        <CreateGroupMembers
                            input_id={members_id}
                            chosen={members()}
                            disabled={is_busy()}
                            on_text_change={texts.on_text_change("members")}
                            on_submit={() => {
                                void submit();
                            }}
                            on_change={(chosen) => {
                                set_members(chosen);
                                set_members_error(undefined);
                            }}
                        />
                        <Show when={members_error()}>
                            {(message) => <p class="create-channel-error">{message()}</p>}
                        </Show>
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
                        <Button
                            variant="secondary"
                            class="create-group-back"
                            disabled={is_busy()}
                            onClick={() => {
                                set_step("settings");
                            }}
                        >
                            {$t({defaultMessage: "Back to settings"})}
                        </Button>
                    </Show>
                    <ButtonLink variant="secondary" href={groups_tab_hash("your")}>
                        {$t({defaultMessage: "Cancel"})}
                    </ButtonLink>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={is_busy()}
                        aria-busy={is_busy() ? "true" : undefined}
                    >
                        <Show
                            when={step() === "members"}
                            fallback={$t({defaultMessage: "Continue to add members"})}
                        >
                            {creating_name() === undefined
                                ? $t({defaultMessage: "Create"})
                                : $t({defaultMessage: "Creating group…"})}
                        </Show>
                    </Button>
                </div>
            </form>
            {/* Outside the form, for its own form not to submit this one. */}
            <Show when={renaming()}>
                {(group) => (
                    <EditGroupDialog
                        group={group()}
                        focus="name"
                        only_name
                        on_close={() => {
                            set_renaming(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
