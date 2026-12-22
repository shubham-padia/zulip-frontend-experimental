// A user group's settings, in the right pane of the user groups
// overlay, as the web app's user_group_edit.ts and
// user_group_edit_members.ts: its name and buttons, then the
// General, Members and Permissions tabs.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import type {Params} from "../api/client.ts";
import {ApiError} from "../api/client.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {channel_settings_hash} from "../channels/channels_route.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CloseIcon, EditIcon, UserGroupIcon} from "../icons.tsx";
import {update_realm} from "../settings/api/realm.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {
    SaveDiscardButtons,
    SettingsBanner,
    SettingsCheckbox,
    create_pending_changes,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";

import type {AssignedPermission, KeptPermissionReason} from "./assigned_permissions.ts";
import {
    get_assigned_channel_permissions,
    get_assigned_group_permissions,
    get_assigned_realm_permissions,
    value_without_group,
} from "./assigned_permissions.ts";
import type {MemberSelection} from "./browse_groups.ts";
import {
    can_be_subgroup,
    get_associated_subgroups,
    get_member_users,
    get_tab_groups,
    same_setting_value,
} from "./browse_groups.ts";
import type {GroupPermissionValues} from "./group_permission_fields.tsx";
import {GroupPermissionFields, group_setting_label} from "./group_permission_fields.tsx";
import {
    can_add_members_to_user_group,
    can_join_user_group,
    can_leave_user_group,
    can_manage_user_group,
    can_remove_members_from_user_group,
    group_permission_settings,
} from "./group_permissions.ts";
import type {GroupSettingsTab} from "./groups_route.ts";
import {group_edit_hash} from "./groups_route.ts";
import {MemberPillInput} from "./member_pill_input.tsx";

// As the web app's max_user_group_name_length.
export const max_user_group_name_length = 100;

export function error_text(error: unknown): string {
    // The server's message is already in the user's language.
    return error instanceof ApiError
        ? error.message
        : $t({defaultMessage: "Could not reach the Zulip server."});
}

// Runs a request, keeping its error to show, and whether it runs.
function create_request(): {
    pending: () => boolean;
    error: () => string | undefined;
    set_error: (error: string | undefined) => void;
    run: (request: () => Promise<void>) => Promise<boolean>;
} {
    const [pending, set_pending] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    return {
        pending,
        error,
        set_error,
        async run(request) {
            set_pending(true);
            set_error(undefined);
            try {
                await request();
                return true;
            } catch (request_error) {
                set_error(error_text(request_error));
                return false;
            } finally {
                set_pending(false);
            }
        },
    };
}

function RequestError(props: {error: string | undefined}): JSX.Element {
    return (
        <Show when={props.error}>
            {(message) => (
                <p class="channels-overlay-error group-settings-error" role="alert">
                    {message()}
                </p>
            )}
        </Show>
    );
}

// The subgroups through which the user is in the group.
function associated_subgroup_names(state: AppState, group: UserGroup): string {
    return intl.formatList(
        get_associated_subgroups(state, group).map((subgroup) =>
            get_display_group_name(subgroup.name),
        ),
    );
}

function group_values(group: UserGroup): GroupPermissionValues {
    return {
        can_manage_group: group.can_manage_group,
        can_mention_group: group.can_mention_group,
        can_add_members_group: group.can_add_members_group,
        can_remove_members_group: group.can_remove_members_group,
        can_join_group: group.can_join_group,
        can_leave_group: group.can_leave_group,
    };
}

const group_in_use_schema = z.object({
    objections: z.array(
        z.object({type: z.string(), supergroup_ids: z.optional(z.array(z.number()))}),
    ),
});

// Why the server did not deactivate a group: it is a subgroup of
// other groups, or, with no supergroup_ids, it is given permissions.
type GroupInUse = {supergroup_ids: number[] | undefined};

function group_in_use(error: unknown): GroupInUse | undefined {
    if (!(error instanceof ApiError) || error.code !== "CANNOT_DEACTIVATE_GROUP_IN_USE") {
        return undefined;
    }
    const parsed = group_in_use_schema.safeParse(error.body);
    if (!parsed.success) {
        return undefined;
    }
    const {objections} = parsed.data;
    return {
        supergroup_ids: objections.every((objection) => objection.type === "subgroup")
            ? objections.flatMap((objection) => objection.supergroup_ids ?? [])
            : undefined,
    };
}

// As the web app's cannot_deactivate_group_banner.hbs.
function GroupInUseBanner(props: {group: UserGroup; in_use: GroupInUse}): JSX.Element {
    const {state} = use_app();
    const supergroups = (): UserGroup[] =>
        (props.in_use.supergroup_ids ?? [])
            .map((group_id) => state.user_groups[group_id])
            .filter((group) => group !== undefined);
    return (
        <div class="channels-overlay-error group-settings-in-use" role="alert">
            <Show
                when={supergroups().length > 0}
                fallback={
                    <>
                        <p>
                            {$t({
                                defaultMessage:
                                    "To deactivate this group, you must first remove all permissions assigned to it.",
                            })}
                        </p>
                        <a href={group_edit_hash(props.group, "permissions")}>
                            {$t({defaultMessage: "View permissions"})}
                        </a>
                    </>
                }
            >
                <p>
                    {rich_t(
                        {
                            defaultMessage:
                                "To deactivate this group, you must first remove it from all other groups. This group is currently a subgroup of: <z-supergroup-names></z-supergroup-names>.",
                        },
                        {
                            "z-supergroup-names": () => (
                                <For each={supergroups()}>
                                    {(supergroup, index) => (
                                        <>
                                            {index() > 0 && ", "}
                                            <a href={group_edit_hash(supergroup, "members")}>
                                                {get_display_group_name(supergroup.name)}
                                            </a>
                                        </>
                                    )}
                                </For>
                            ),
                        },
                    )}
                </p>
            </Show>
        </div>
    );
}

// Asks before joining a group directly that the user is already in
// through a subgroup, as the web app's
// confirm_join_group_direct_member.hbs.
function JoinGroupDialog(props: {
    group: UserGroup;
    on_submit: () => Promise<void>;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Join group?"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            on_submit={props.on_submit}
            on_close={props.on_close}
        >
            <p>
                {$t(
                    {
                        defaultMessage:
                            "You are already a member of this group because you are a member of a subgroup ({subgroup_names}). Are you sure you want to join it directly as well?",
                    },
                    {subgroup_names: associated_subgroup_names(state, props.group)},
                )}
            </p>
        </SettingsDialog>
    );
}

function GroupTitle(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const request = create_request();
    const [confirming_deactivation, set_confirming_deactivation] = createSignal(false);
    const [confirming_join, set_confirming_join] = createSignal(false);
    const [in_use, set_in_use] = createSignal<GroupInUse>();
    const can_manage = (): boolean => can_manage_user_group(state, props.group);
    const is_direct_member = (): boolean => props.group.members.includes(state.current_user_id);
    const can_join_or_leave = (): boolean =>
        !props.group.deactivated &&
        (is_direct_member()
            ? can_leave_user_group(state, props.group)
            : can_join_user_group(state, props.group));
    createEffect(
        () => props.group.id,
        () => {
            set_confirming_deactivation(false);
            set_confirming_join(false);
            set_in_use(undefined);
            request.set_error(undefined);
        },
    );

    async function update_membership(): Promise<void> {
        const me = [state.current_user_id];
        await actions.update_user_group_membership(
            props.group.id,
            "members",
            is_direct_member() ? {add: [], delete: me} : {add: me, delete: []},
        );
    }

    function join_or_leave(): void {
        if (!is_direct_member() && is_user_in_group(props.group.id, state.current_user_id, state)) {
            set_confirming_join(true);
            return;
        }
        void request.run(update_membership);
    }

    async function deactivate(): Promise<void> {
        let objection: GroupInUse | undefined;
        const ok = await request.run(async () => {
            try {
                await actions.deactivate_user_group(props.group.id);
            } catch (error) {
                objection = group_in_use(error);
                if (objection === undefined) {
                    throw error;
                }
            }
        });
        if (ok) {
            set_confirming_deactivation(false);
            set_in_use(objection);
        }
    }

    return (
        <>
            <div class="group-settings-title">
                <h3 class="group-settings-name">
                    <span class="group-settings-name-text">
                        {get_display_group_name(props.group.name)}
                    </span>
                    <Show when={props.group.deactivated}>
                        <span class="group-settings-deactivated-tag">
                            {$t({defaultMessage: "Deactivated"})}
                        </span>
                    </Show>
                </h3>
                <Show when={!props.group.is_system_group}>
                    <div class="group-settings-buttons">
                        <button
                            type="button"
                            class={[
                                "channels-overlay-subscribe",
                                "group-settings-join",
                                {"channels-overlay-subscribe-active": !is_direct_member()},
                            ]}
                            disabled={!can_join_or_leave() || request.pending()}
                            aria-busy={request.pending() ? "true" : undefined}
                            onClick={() => {
                                join_or_leave();
                            }}
                        >
                            {is_direct_member()
                                ? $t({defaultMessage: "Leave group"})
                                : $t({defaultMessage: "Join group"})}
                        </button>
                        <Show when={can_manage()}>
                            <Show
                                when={props.group.deactivated}
                                fallback={
                                    <button
                                        type="button"
                                        class="group-settings-danger"
                                        onClick={() => {
                                            set_in_use(undefined);
                                            set_confirming_deactivation(true);
                                        }}
                                    >
                                        {$t({defaultMessage: "Deactivate group"})}
                                    </button>
                                }
                            >
                                <button
                                    type="button"
                                    class="channels-overlay-subscribe group-settings-reactivate"
                                    disabled={request.pending()}
                                    onClick={() => {
                                        void request.run(async () => {
                                            await actions.update_user_group(props.group.id, {
                                                deactivated: false,
                                            });
                                        });
                                    }}
                                >
                                    {$t({defaultMessage: "Reactivate group"})}
                                </button>
                            </Show>
                        </Show>
                    </div>
                </Show>
            </div>
            <Show when={confirming_deactivation() && !props.group.deactivated}>
                <div class="group-settings-confirm" role="alertdialog" aria-live="polite">
                    <div class="group-settings-confirm-text">
                        <strong>
                            {$t(
                                {defaultMessage: "Deactivate {group_name}?"},
                                {group_name: get_display_group_name(props.group.name)},
                            )}
                        </strong>
                        <span>
                            {$t({defaultMessage: "You can always reactivate this group later."})}
                        </span>
                    </div>
                    <button
                        type="button"
                        class="create-channel-cancel"
                        onClick={() => {
                            set_confirming_deactivation(false);
                        }}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
                    <button
                        type="button"
                        class="group-settings-danger group-settings-danger-solid"
                        disabled={request.pending()}
                        onClick={() => {
                            void deactivate();
                        }}
                    >
                        {$t({defaultMessage: "Deactivate"})}
                    </button>
                </div>
            </Show>
            <Show when={confirming_join()}>
                <JoinGroupDialog
                    group={props.group}
                    on_submit={update_membership}
                    on_close={() => {
                        set_confirming_join(false);
                    }}
                />
            </Show>
            <Show when={props.group.deactivated ? undefined : in_use()}>
                {(objection) => <GroupInUseBanner group={props.group} in_use={objection()} />}
            </Show>
            <RequestError error={request.error()} />
        </>
    );
}

function GroupInfoForm(props: {group: UserGroup; on_done: () => void}): JSX.Element {
    const {actions} = use_app();
    const request = create_request();
    const [name, set_name] = createSignal(untrack(() => props.group.name));
    const [description, set_description] = createSignal(untrack(() => props.group.description));
    return (
        <form
            class="group-info-form"
            novalidate
            onSubmit={(event) => {
                event.preventDefault();
                const new_name = name().trim();
                const new_description = description().trim();
                if (new_name === "") {
                    request.set_error($t({defaultMessage: "Please enter a name for the group."}));
                    return;
                }
                void (async () => {
                    const ok = await request.run(async () => {
                        await actions.update_user_group(props.group.id, {
                            ...(new_name !== props.group.name && {name: new_name}),
                            ...(new_description !== props.group.description && {
                                description: new_description,
                            }),
                        });
                    });
                    if (ok) {
                        props.on_done();
                    }
                })();
            }}
        >
            <label class="create-channel-field">
                <span class="create-channel-label">{$t({defaultMessage: "User group name"})}</span>
                <input
                    class="create-channel-input group-info-name"
                    type="text"
                    autocomplete="off"
                    maxlength={max_user_group_name_length}
                    value={name()}
                    onInput={(event) => {
                        set_name(event.currentTarget.value);
                    }}
                />
            </label>
            <label class="create-channel-field">
                <span class="create-channel-label">
                    {$t({defaultMessage: "User group description"})}
                </span>
                <textarea
                    class="create-channel-input group-info-description"
                    rows="3"
                    value={description()}
                    onInput={(event) => {
                        set_description(event.currentTarget.value);
                    }}
                />
            </label>
            <RequestError error={request.error()} />
            <div class="group-settings-actions">
                <button
                    type="button"
                    class="create-channel-cancel"
                    onClick={() => {
                        props.on_done();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </button>
                <button type="submit" class="create-channel-submit" disabled={request.pending()}>
                    {$t({defaultMessage: "Save changes"})}
                </button>
            </div>
        </form>
    );
}

function GeneralTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const [editing, set_editing] = createSignal(false);
    const can_manage = (): boolean => can_manage_user_group(state, props.group);
    // The settings as the user changed them, until saved.
    const [changes, set_changes] = createSignal<Partial<GroupPermissionValues>>({});
    const request = create_request();
    createEffect(
        () => props.group.id,
        () => {
            set_editing(false);
            set_changes({});
        },
    );
    const values = (): GroupPermissionValues => ({...group_values(props.group), ...changes()});
    const changed_settings = (): GroupPermissionSetting[] =>
        group_permission_settings.filter((setting) => {
            const value = changes()[setting];
            return value !== undefined && !same_setting_value(value, props.group[setting]);
        });
    const creator = (): string | undefined => {
        const creator_id = props.group.creator_id;
        return creator_id === null
            ? undefined
            : (state.users[creator_id]?.full_name ?? $t({defaultMessage: "Unknown user"}));
    };
    const date_created = (): string | undefined =>
        props.group.date_created === null
            ? undefined
            : intl.formatDate(props.group.date_created * 1000, {dateStyle: "medium"});

    async function save(): Promise<void> {
        const group = props.group;
        await request.run(async () => {
            await actions.update_user_group(group.id, {
                permissions: changed_settings().map((setting) => ({
                    setting,
                    new_value: values()[setting],
                    old_value: group[setting],
                })),
            });
        });
        if (request.error() === undefined) {
            set_changes({});
        }
    }

    return (
        <div class="group-settings-section">
            <Show when={props.group.deactivated}>
                <p class="group-settings-banner">
                    {$t({
                        defaultMessage:
                            "This group is deactivated. It can't be mentioned or used for any permissions.",
                    })}
                </p>
            </Show>
            <Show
                when={editing()}
                fallback={
                    <div class="group-settings-field">
                        <div class="group-settings-label-row">
                            <h4 class="create-channel-label">
                                {$t({defaultMessage: "Description"})}
                            </h4>
                            <Show when={!props.group.is_system_group && can_manage()}>
                                <button
                                    type="button"
                                    class="channels-overlay-close group-settings-edit"
                                    aria-label={$t({defaultMessage: "Change group info"})}
                                    data-tooltip={$t({defaultMessage: "Change group info"})}
                                    onClick={() => {
                                        set_editing(true);
                                    }}
                                >
                                    <EditIcon class="group-settings-edit-icon" />
                                </button>
                            </Show>
                        </div>
                        <p class="group-settings-description">
                            {props.group.description === ""
                                ? $t({defaultMessage: "No description."})
                                : props.group.description}
                        </p>
                    </div>
                }
            >
                <GroupInfoForm
                    group={props.group}
                    on_done={() => {
                        set_editing(false);
                    }}
                />
            </Show>
            <Show when={!props.group.is_system_group}>
                <p class="group-settings-details">
                    <Switch>
                        <Match when={creator() !== undefined && date_created() !== undefined}>
                            {$t(
                                {
                                    defaultMessage:
                                        "Created by {user} on {date}. Group ID: {group_id}.",
                                },
                                {user: creator(), date: date_created(), group_id: props.group.id},
                            )}
                        </Match>
                        <Match when={date_created() !== undefined}>
                            {$t(
                                {defaultMessage: "Created on {date}. Group ID: {group_id}."},
                                {date: date_created(), group_id: props.group.id},
                            )}
                        </Match>
                        <Match when={true}>
                            {$t(
                                {defaultMessage: "Group ID: {group_id}."},
                                {group_id: props.group.id},
                            )}
                        </Match>
                    </Switch>
                </p>
                <section class="group-settings-permissions">
                    <h4 class="group-settings-subtitle">
                        {$t({defaultMessage: "Group permissions"})}
                    </h4>
                    <GroupPermissionFields
                        values={values()}
                        group_id={props.group.id}
                        disabled={!can_manage()}
                        on_change={(setting, value) => {
                            set_changes((current) => ({...current, [setting]: value}));
                        }}
                    />
                    <RequestError error={request.error()} />
                    <Show when={changed_settings().length > 0}>
                        <div class="group-settings-actions">
                            <button
                                type="button"
                                class="create-channel-cancel"
                                onClick={() => {
                                    set_changes({});
                                    request.set_error(undefined);
                                }}
                            >
                                {$t({defaultMessage: "Discard"})}
                            </button>
                            <button
                                type="button"
                                class="create-channel-submit group-settings-save"
                                disabled={request.pending()}
                                onClick={() => {
                                    void save();
                                }}
                            >
                                {request.pending()
                                    ? $t({defaultMessage: "Saving…"})
                                    : $t({defaultMessage: "Save changes"})}
                            </button>
                        </div>
                    </Show>
                </section>
            </Show>
        </div>
    );
}

// The names of the users and groups that adding members added, and of
// those that were members already.
type AddedMembers = {added: string[]; already_members: string[]};

// As the web app's user_group_membership_request_result.hbs, names
// the members only when they are few.
function added_members_text({added, already_members}: AddedMembers): string[] {
    if (added.length === 0) {
        return [$t({defaultMessage: "All users were already members."})];
    }
    const by_name = added.length + already_members.length <= 5;
    return [
        by_name
            ? $t({defaultMessage: "Added: {names}."}, {names: intl.formatList(added)})
            : $t(
                  {
                      defaultMessage:
                          "{count, plural, one {Added: # member.} other {Added: # members.}}",
                  },
                  {count: added.length},
              ),
        ...(already_members.length === 0
            ? []
            : [
                  by_name
                      ? $t(
                            {defaultMessage: "Already a member: {names}."},
                            {names: intl.formatList(already_members)},
                        )
                      : $t(
                            {
                                defaultMessage:
                                    "{count, plural, one {Already a member: # user.} other {Already members: # users.}}",
                            },
                            {count: already_members.length},
                        ),
              ]),
    ];
}

function MembersTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const [filter, set_filter] = createSignal("");
    const [to_add, set_to_add] = createSignal<MemberSelection>({user_ids: [], group_ids: []});
    const add_request = create_request();
    const [added, set_added] = createSignal<AddedMembers>();
    const remove_request = create_request();
    const [confirming_leave, set_confirming_leave] = createSignal(false);
    createEffect(
        () => props.group.id,
        () => {
            set_to_add({user_ids: [], group_ids: []});
            set_added(undefined);
            set_filter("");
            set_confirming_leave(false);
        },
    );
    const can_add = (): boolean =>
        !props.group.is_system_group &&
        !props.group.deactivated &&
        can_add_members_to_user_group(state, props.group);
    const can_remove = (): boolean =>
        !props.group.is_system_group &&
        !props.group.deactivated &&
        can_remove_members_from_user_group(state, props.group);
    const is_member = (): boolean => is_user_in_group(props.group.id, state.current_user_id, state);
    const subgroup_candidates = createMemo(() =>
        [...get_tab_groups(state, "roles"), ...get_tab_groups(state, "all")].filter((group) =>
            can_be_subgroup(state, group, props.group),
        ),
    );
    const query = (): string => filter().trim().toLocaleLowerCase();
    const members = createMemo(() =>
        get_member_users(state, props.group).filter(
            ({user}) =>
                user === undefined ||
                user.full_name.toLocaleLowerCase().includes(query()) ||
                (user.delivery_email ?? user.email).toLocaleLowerCase().includes(query()),
        ),
    );
    const subgroups = createMemo(() =>
        props.group.direct_subgroup_ids
            .map((group_id) => state.user_groups[group_id])
            .filter(
                (group): group is UserGroup =>
                    group !== undefined &&
                    get_display_group_name(group.name).toLocaleLowerCase().includes(query()),
            ),
    );

    const user_name = (user_id: number): string =>
        state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});

    async function add(): Promise<void> {
        const {user_ids, group_ids} = to_add();
        const new_user_ids = user_ids.filter((id) => !props.group.members.includes(id));
        const group_id = props.group.id;
        const result: AddedMembers = {
            added: [
                ...new_user_ids.map((id) => user_name(id)),
                ...group_ids.map((id) => get_display_group_name(state.user_groups[id]?.name ?? "")),
            ],
            already_members: user_ids
                .filter((id) => props.group.members.includes(id))
                .map((id) => user_name(id)),
        };
        set_added(undefined);
        const ok = await add_request.run(async () => {
            if (new_user_ids.length > 0) {
                await actions.update_user_group_membership(group_id, "members", {
                    add: new_user_ids,
                    delete: [],
                });
            }
            if (group_ids.length > 0) {
                await actions.update_user_group_membership(group_id, "subgroups", {
                    add: group_ids,
                    delete: [],
                });
            }
        });
        // The user may have opened another group meanwhile.
        if (ok && props.group.id === group_id) {
            set_to_add({user_ids: [], group_ids: []});
            set_added(result);
        }
    }

    async function remove(kind: "members" | "subgroups", id: number): Promise<void> {
        await actions.update_user_group_membership(props.group.id, kind, {add: [], delete: [id]});
    }

    function on_remove(kind: "members" | "subgroups", id: number): void {
        // As the web app, leaving a group the user could not rejoin
        // asks first.
        if (
            kind === "members" &&
            id === state.current_user_id &&
            !can_join_user_group(state, props.group)
        ) {
            set_confirming_leave(true);
            return;
        }
        void remove_request.run(async () => remove(kind, id));
    }

    function RemoveButton(button_props: {
        name: string;
        kind: "members" | "subgroups";
        id: number;
    }): JSX.Element {
        return (
            <Show when={can_remove()}>
                <button
                    type="button"
                    class="channels-overlay-close group-member-remove"
                    aria-label={$t({defaultMessage: "Remove {name}"}, {name: button_props.name})}
                    data-tooltip={$t({defaultMessage: "Remove"})}
                    disabled={remove_request.pending()}
                    onClick={() => {
                        on_remove(button_props.kind, button_props.id);
                    }}
                >
                    <CloseIcon class="group-member-remove-icon" />
                </button>
            </Show>
        );
    }

    return (
        <div class="group-settings-section">
            <p class="group-membership-status">
                <Switch>
                    <Match when={props.group.members.includes(state.current_user_id)}>
                        {props.group.is_system_group
                            ? $t({defaultMessage: "You have this role."})
                            : $t({defaultMessage: "You are a member of this group."})}
                    </Match>
                    <Match when={is_member() && props.group.is_system_group}>
                        {$t(
                            {
                                defaultMessage:
                                    "You have this role because you have a higher role ({subgroup_names}).",
                            },
                            {subgroup_names: associated_subgroup_names(state, props.group)},
                        )}
                    </Match>
                    <Match when={is_member()}>
                        {$t(
                            {
                                defaultMessage:
                                    "You are a member of this group because you are a member of a subgroup ({subgroup_names}).",
                            },
                            {subgroup_names: associated_subgroup_names(state, props.group)},
                        )}
                    </Match>
                    <Match when={true}>
                        {props.group.is_system_group
                            ? $t({defaultMessage: "You do not have this role."})
                            : $t({defaultMessage: "You are not a member of this group."})}
                    </Match>
                </Switch>
            </p>
            <Show when={can_add()}>
                <form
                    class="group-add-members"
                    novalidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        void add();
                    }}
                >
                    <h4 class="group-settings-subtitle">{$t({defaultMessage: "Add members"})}</h4>
                    <div class="group-add-members-row">
                        <MemberPillInput
                            selection={to_add()}
                            on_change={set_to_add}
                            groups={subgroup_candidates()}
                            placeholder={$t({defaultMessage: "Add users or groups"})}
                            label={$t({defaultMessage: "Members to add"})}
                        />
                        <button
                            type="submit"
                            class="create-channel-submit group-add-members-submit"
                            disabled={
                                add_request.pending() ||
                                to_add().user_ids.length + to_add().group_ids.length === 0
                            }
                        >
                            {$t({defaultMessage: "Add"})}
                        </button>
                    </div>
                    <p class="group-settings-hint">
                        {$t({defaultMessage: "You can add members by name or email address."})}
                    </p>
                    <RequestError error={add_request.error()} />
                    <Show when={added()}>
                        {(result) => (
                            <SettingsBanner variant="success">
                                <For each={added_members_text(result())}>
                                    {(line) => <p>{line}</p>}
                                </For>
                            </SettingsBanner>
                        )}
                    </Show>
                </form>
            </Show>
            <div class="group-members-header">
                <h4 class="group-settings-subtitle">{$t({defaultMessage: "Members"})}</h4>
                <input
                    type="search"
                    class="channels-overlay-filter group-members-filter"
                    placeholder={$t({defaultMessage: "Filter"})}
                    aria-label={$t({defaultMessage: "Filter members"})}
                    autocomplete="off"
                    value={filter()}
                    onInput={(event) => {
                        set_filter(event.currentTarget.value);
                    }}
                />
            </div>
            <RequestError error={remove_request.error()} />
            <Show
                when={members().length + subgroups().length > 0}
                fallback={
                    <p class="group-settings-empty">
                        {query() === ""
                            ? $t({defaultMessage: "This group has no members."})
                            : $t({defaultMessage: "No group members match your current filter."})}
                    </p>
                }
            >
                <ul class="group-members-list" aria-label={$t({defaultMessage: "Members"})}>
                    <For each={subgroups()}>
                        {(subgroup) => (
                            <li class="group-member-row" data-group-id={subgroup.id}>
                                <a
                                    class="group-member-link"
                                    href={group_edit_hash(subgroup, "members")}
                                >
                                    <span class="group-member-group-icon">
                                        <UserGroupIcon class="group-member-icon" />
                                    </span>
                                    <span class="group-member-name">
                                        {get_display_group_name(subgroup.name)}
                                    </span>
                                </a>
                                <RemoveButton
                                    name={get_display_group_name(subgroup.name)}
                                    kind="subgroups"
                                    id={subgroup.id}
                                />
                            </li>
                        )}
                    </For>
                    <For each={members()}>
                        {(member) => (
                            <li class="group-member-row" data-user-id={member.user_id}>
                                <span class="group-member-link">
                                    <img
                                        class="group-member-avatar"
                                        src={
                                            member.user === undefined
                                                ? `/avatar/${member.user_id}`
                                                : user_avatar_url(member.user)
                                        }
                                        alt=""
                                    />
                                    <span class="group-member-name">
                                        {member.user?.full_name ??
                                            $t({defaultMessage: "Unknown user"})}
                                    </span>
                                    <Show when={member.user?.delivery_email ?? member.user?.email}>
                                        {(email) => (
                                            <span class="group-member-email">{email()}</span>
                                        )}
                                    </Show>
                                </span>
                                <RemoveButton
                                    name={
                                        member.user?.full_name ??
                                        $t({defaultMessage: "Unknown user"})
                                    }
                                    kind="members"
                                    id={member.user_id}
                                />
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
            <Show when={confirming_leave()}>
                <SettingsDialog
                    title={$t(
                        {defaultMessage: "Leave {group_name}"},
                        {group_name: get_display_group_name(props.group.name)},
                    )}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    submit_variant="danger"
                    on_submit={async () => remove("members", state.current_user_id)}
                    on_close={() => {
                        set_confirming_leave(false);
                    }}
                >
                    <p>
                        {$t({
                            defaultMessage:
                                "Once you leave this group, you will not be able to rejoin.",
                        })}
                    </p>
                </SettingsDialog>
            </Show>
        </div>
    );
}

function kept_permission_text(reason: KeptPermissionReason): string {
    switch (reason.type) {
        case "inherited":
            return $t(
                {
                    defaultMessage:
                        "This group has this permission because it's a subgroup of {supergroup_name}.",
                },
                {supergroup_name: get_display_group_name(reason.supergroup.name)},
            );
        case "not_allowed":
            return $t({defaultMessage: "You are not allowed to remove this permission."});
        case "sole_holder":
            return $t({
                defaultMessage:
                    "This permission cannot be removed, as it would mean that nobody is allowed to take this action.",
            });
        default:
            return reason satisfies never;
    }
}

// The new and old value of a setting, which the server compares with
// its own so that two edits do not overwrite each other.
type RemovedPermission<Setting extends string> = {
    setting: Setting;
    new_value: GroupSettingValue;
    old_value: GroupSettingValue;
};

function removal_params(removed: RemovedPermission<string>[]): Params {
    return Object.fromEntries(
        removed.map(({setting, new_value, old_value}) => [
            setting,
            {new: new_value, old: old_value},
        ]),
    );
}

// The permissions the group has in one place, such as a channel.
// Unchecking one takes it away, once saved.
function AssignedPermissionList<Setting extends string>(props: {
    group: UserGroup;
    title: JSX.Element;
    permissions: AssignedPermission<Setting>[];
    // Whether to say that the user may not remove a permission.
    explain_not_allowed: boolean;
    on_remove: (removed: RemovedPermission<Setting>[]) => Promise<void>;
}): JSX.Element {
    const {state} = use_app();
    const pending = create_pending_changes();
    const is_assigned = (setting: string): boolean =>
        props.permissions.some((permission) => permission.setting === setting);
    const remove_unchecked = async (changes: Record<string, unknown>): Promise<void> => {
        await props.on_remove(
            props.permissions
                .filter(({setting}) => Object.hasOwn(changes, setting))
                .map(({setting, value}) => ({
                    setting,
                    new_value: value_without_group(state, value, props.group),
                    old_value: value,
                })),
        );
    };
    return (
        <div class="group-assigned-permission-list">
            <div class="group-assigned-permission-header">
                <h5 class="group-assigned-permission-owner">{props.title}</h5>
                <SaveDiscardButtons pending={pending} on_save={remove_unchecked} />
            </div>
            <For each={props.permissions} keyed={(permission) => permission.setting}>
                {(permission) => {
                    const setting = untrack(() => permission().setting);
                    const assigned = (): boolean => is_assigned(setting);
                    const explanation = (): string | undefined => {
                        const reason = permission().kept_because;
                        return reason === undefined ||
                            (reason.type === "not_allowed" && !props.explain_not_allowed)
                            ? undefined
                            : kept_permission_text(reason);
                    };
                    return (
                        <SettingsCheckbox
                            class="group-assigned-permission"
                            label={permission().label}
                            checked={pending.value(setting, assigned, z.boolean())}
                            on_change={(checked) => {
                                pending.set(setting, checked, assigned());
                            }}
                            disabled={permission().kept_because !== undefined}
                            description={explanation()}
                        />
                    );
                }}
            </For>
        </div>
    );
}

// The permissions the group has, as the web app's Permissions tab:
// the settings of the organization, of channels and of other groups
// that name it or a group that contains it.
function PermissionsTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions, account} = use_app();
    const realm_permissions = createMemo(() => get_assigned_realm_permissions(state, props.group));
    const channel_permissions = createMemo(() =>
        get_assigned_channel_permissions(state, props.group),
    );
    const group_permissions = createMemo(() =>
        get_assigned_group_permissions(state, props.group, group_setting_label),
    );
    const all_permissions = createMemo((): AssignedPermission[] =>
        [...realm_permissions(), ...channel_permissions(), ...group_permissions()].flatMap(
            ({permissions}): AssignedPermission[] => permissions,
        ),
    );
    // Said once for all of them when the user may remove none.
    const none_allowed = createMemo(() =>
        all_permissions().every(({kept_because}) => kept_because?.type === "not_allowed"),
    );
    return (
        <div class="group-settings-section">
            <Show
                when={all_permissions().length > 0}
                fallback={
                    <p class="group-settings-empty">
                        {props.group.is_system_group
                            ? $t({defaultMessage: "This role has no assigned permissions."})
                            : $t({defaultMessage: "This group has no assigned permissions."})}
                    </p>
                }
            >
                <Show when={none_allowed()}>
                    <p class="group-settings-details">
                        {$t({defaultMessage: "You are not allowed to remove these permissions."})}
                    </p>
                </Show>
                <Show when={realm_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "Organization permissions"})}
                        </h4>
                        <For each={realm_permissions()} keyed={(entry) => entry.title}>
                            {(entry) => (
                                <AssignedPermissionList
                                    group={props.group}
                                    title={entry().title}
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await update_realm(account, removal_params(removed));
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
                <Show when={channel_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "Channel permissions"})}
                        </h4>
                        <For
                            each={channel_permissions()}
                            keyed={(entry) => entry.channel.stream_id}
                        >
                            {(entry) => (
                                <AssignedPermissionList
                                    group={props.group}
                                    title={
                                        <a
                                            href={channel_settings_hash(
                                                entry().channel,
                                                "permissions",
                                            )}
                                        >
                                            <ChannelIcon
                                                class="group-assigned-permission-owner-icon"
                                                channel={entry().channel}
                                            />
                                            {entry().channel.name}
                                        </a>
                                    }
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await update_channel(
                                            account,
                                            entry().channel.stream_id,
                                            removal_params(removed),
                                        );
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
                <Show when={group_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "User group permissions"})}
                        </h4>
                        <For each={group_permissions()} keyed={(entry) => entry.group.id}>
                            {(entry) => (
                                <AssignedPermissionList
                                    group={props.group}
                                    title={
                                        <a href={group_edit_hash(entry().group)}>
                                            {get_display_group_name(entry().group.name)}
                                        </a>
                                    }
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await actions.update_user_group(entry().group.id, {
                                            permissions: removed,
                                        });
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
            </Show>
        </div>
    );
}

export function GroupSettings(props: {group: UserGroup; tab: GroupSettingsTab}): JSX.Element {
    const tabs = (): {tab: GroupSettingsTab; label: string}[] => [
        {tab: "general", label: $t({defaultMessage: "General"})},
        {tab: "members", label: $t({defaultMessage: "Members"})},
        {tab: "permissions", label: $t({defaultMessage: "Permissions"})},
    ];
    return (
        <div class="group-settings" data-group-id={props.group.id}>
            <GroupTitle group={props.group} />
            <nav
                class="channels-overlay-tabs group-settings-tabs"
                aria-label={$t({defaultMessage: "Group settings"})}
            >
                <For each={tabs()}>
                    {(item) => (
                        <a
                            class="channels-overlay-tab"
                            href={group_edit_hash(props.group, item.tab)}
                            aria-current={item.tab === props.tab ? "page" : undefined}
                        >
                            {item.label}
                        </a>
                    )}
                </For>
            </nav>
            <div class="group-settings-body">
                <Switch>
                    <Match when={props.tab === "members"}>
                        <MembersTab group={props.group} />
                    </Match>
                    <Match when={props.tab === "permissions"}>
                        <PermissionsTab group={props.group} />
                    </Match>
                    <Match when={true}>
                        <GeneralTab group={props.group} />
                    </Match>
                </Switch>
            </div>
        </div>
    );
}
