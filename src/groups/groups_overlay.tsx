// The user groups overlay, at "#groups/...", as the web app's
// user_group_edit.ts: the groups on the left, to browse, join and
// leave, and the selected group's settings, or the form to create
// one, on the right. It opens over the current view, which stays
// behind it, as the Channels overlay does.

import "../channels/channels_overlay.css";
import "./groups_overlay.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {OverlayBackLink} from "../channels/overlay_back_link.tsx";
import {ButtonLink} from "../controls/button.tsx";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CheckIcon, ChevronRightIcon, CloseIcon, PlusIcon} from "../icons.tsx";
import {overlay_shows_both_panes} from "../layout/media_query.ts";
import {Modal} from "../layout/modal.tsx";
import {SegmentedLinks} from "../layout/segmented_tabs.tsx";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {SettingsFilterInput, SettingsSelect} from "../settings/settings_controls.tsx";
import {UpgradeBanner} from "../settings/upgrade_banner.tsx";
import {use_app} from "../state/app_context.ts";
import type {UserGroup} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

import type {GroupVisibility} from "./browse_groups.ts";
import {
    filter_groups,
    get_associated_subgroups,
    get_tab_groups,
    has_both_visibilities,
} from "./browse_groups.ts";
import {CreateGroupForm} from "./create_group_form.tsx";
import {
    can_create_user_groups,
    can_join_user_group,
    can_leave_user_group,
} from "./group_permissions.ts";
import {GroupSettings, remembered_tab} from "./group_settings.tsx";
import type {GroupsRoute, GroupsTab} from "./groups_route.ts";
import {
    group_edit_hash,
    groups_tab_hash,
    new_group_hash,
    parse_groups_hash,
} from "./groups_route.ts";

function GroupRow(props: {
    group: UserGroup;
    // Its place in the list, not all of which is drawn.
    position: number;
    list_size: number;
    is_active: boolean;
    on_error: (error: string) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [pending, set_pending] = createSignal(false);
    const is_member = (): boolean => is_user_in_group(props.group.id, state.current_user_id, state);
    const is_direct_member = (): boolean => props.group.members.includes(state.current_user_id);
    const can_toggle = (): boolean =>
        !props.group.deactivated &&
        (is_member()
            ? is_direct_member() && can_leave_user_group(state, props.group)
            : can_join_user_group(state, props.group));
    let link: HTMLAnchorElement | undefined;
    // A link to a group's settings focuses its row, as in the Channels
    // overlay.
    onSettled(() => {
        if (props.is_active) {
            link?.focus();
        }
    });
    // As the web app's tooltips on the button.
    const toggle_title = (): string => {
        const name = props.group.name;
        if (is_member()) {
            if (props.group.deactivated) {
                return $t({defaultMessage: "You cannot leave a deactivated user group."});
            }
            if (!is_direct_member()) {
                return $t(
                    {
                        defaultMessage:
                            "You are a member of this group because you are a member of a subgroup ({subgroup_names}).",
                    },
                    {
                        subgroup_names: get_associated_subgroups(state, props.group)
                            .map((group) => get_display_group_name(group.name))
                            .join(", "),
                    },
                );
            }
            return can_toggle()
                ? $t({defaultMessage: "Leave group {name}"}, {name})
                : $t({defaultMessage: "You do not have permission to leave this group."});
        }
        if (props.group.deactivated) {
            return $t({defaultMessage: "You cannot join a deactivated user group."});
        }
        return can_toggle()
            ? $t({defaultMessage: "Join group {name}"}, {name})
            : $t({defaultMessage: "You do not have permission to join this group."});
    };

    async function toggle(): Promise<void> {
        const me = [state.current_user_id];
        const joins = !is_direct_member();
        set_pending(true);
        try {
            await actions.update_user_group_membership(
                props.group.id,
                "members",
                joins ? {add: me, delete: []} : {add: [], delete: me},
            );
            // As the web app, joining a group opens it.
            if (joins && !props.is_active && overlay_shows_both_panes()) {
                window.location.hash = group_edit_hash(props.group, remembered_tab());
            }
        } catch (error) {
            props.on_error(error_text(error));
        } finally {
            set_pending(false);
        }
    }

    return (
        <li
            class={[
                "channels-overlay-row",
                "groups-overlay-row",
                {
                    "is-highlighted": props.is_active,
                    "groups-overlay-row-deactivated": props.group.deactivated,
                },
            ]}
            data-group-id={props.group.id}
            aria-posinset={props.position}
            aria-setsize={props.list_size}
        >
            <Show when={!props.group.is_system_group}>
                <button
                    type="button"
                    class={["groups-overlay-check", {"groups-overlay-check-checked": is_member()}]}
                    disabled={!can_toggle() || pending()}
                    aria-pressed={is_member() ? "true" : "false"}
                    aria-label={toggle_title()}
                    data-tooltip={toggle_title()}
                    onClick={() => {
                        void toggle();
                    }}
                >
                    <CheckIcon class="groups-overlay-check-icon" />
                </button>
            </Show>
            <a
                ref={(element) => {
                    link = element;
                }}
                class="channels-overlay-row-link groups-overlay-row-link"
                href={group_edit_hash(props.group, remembered_tab())}
                aria-current={props.is_active ? "true" : undefined}
            >
                <span class="channels-overlay-row-text">
                    <span class="groups-overlay-row-title">
                        <span dir="auto" class="channels-overlay-row-name">
                            {get_display_group_name(props.group.name)}
                        </span>
                        <Show when={props.group.deactivated}>
                            <span class="group-settings-deactivated-tag">
                                {$t({defaultMessage: "Deactivated"})}
                            </span>
                        </Show>
                    </span>
                    <span class="channels-overlay-row-description groups-overlay-row-description">
                        {props.group.description === ""
                            ? $t({defaultMessage: "No description."})
                            : props.group.description}
                    </span>
                </span>
                <ChevronRightIcon class="groups-overlay-row-chevron" />
            </a>
        </li>
    );
}

function GroupsTabs(props: {tab: GroupsTab}): JSX.Element {
    const tabs = (): {tab: GroupsTab; label: string}[] => [
        {tab: "your", label: $t({defaultMessage: "Your groups"})},
        {tab: "all", label: $t({defaultMessage: "All groups"})},
        {tab: "roles", label: $t({defaultMessage: "Roles"})},
    ];
    return (
        <SegmentedLinks
            label={$t({defaultMessage: "Group lists"})}
            value={props.tab}
            tabs={tabs().map(({tab, label}) => ({key: tab, label, href: groups_tab_hash(tab)}))}
        />
    );
}

function GroupList(props: {tab: GroupsTab; active_group: UserGroup | undefined}): JSX.Element {
    const {state} = use_app();
    const [filter, set_filter] = createSignal("");
    const [visibility, set_visibility] = createSignal<GroupVisibility>("active");
    const [error, set_error] = createSignal<string>();
    // A link to a deactivated group shows the deactivated groups, as
    // in the web app. Whether the group is deactivated is read as the
    // link opens, so deactivating the open group leaves the list.
    createEffect(
        () => props.active_group?.id,
        () => {
            untrack(() => {
                const group = props.active_group;
                if (group !== undefined) {
                    set_visibility(group.deactivated ? "deactivated" : "active");
                }
            });
        },
    );
    const tab_groups = createMemo(() => get_tab_groups(state, props.tab));
    const groups = createMemo(() =>
        filter_groups(tab_groups(), {
            filter: filter(),
            visibility: props.tab === "roles" ? "all" : visibility(),
        }),
    );
    let filter_input: HTMLInputElement | undefined;
    onSettled(() => {
        if (props.active_group === undefined) {
            filter_input?.focus();
        }
    });
    const empty_message = (): string => {
        if (filter().trim() !== "" || has_both_visibilities(tab_groups())) {
            return props.tab === "roles"
                ? $t({defaultMessage: "There are no roles matching your filters."})
                : $t({defaultMessage: "There are no groups matching your filters."});
        }
        if (props.tab === "your" && get_tab_groups(state, "all").length > 0) {
            return $t({defaultMessage: "You are not a member of any user groups."});
        }
        if (props.tab === "roles") {
            return $t({defaultMessage: "There are no roles you can view in this organization."});
        }
        return $t({
            defaultMessage: "There are no user groups you can view in this organization.",
        });
    };
    return (
        <div class="groups-overlay-left">
            <div class="channels-overlay-toolbar groups-overlay-toolbar">
                <GroupsTabs tab={props.tab} />
                <div class="groups-overlay-filters">
                    <SettingsFilterInput
                        class="channels-overlay-filter"
                        value={filter()}
                        label={$t({defaultMessage: "Filter"})}
                        input_ref={(element) => {
                            filter_input = element;
                        }}
                        on_input={set_filter}
                    />
                    <Show when={props.tab !== "roles" && has_both_visibilities(tab_groups())}>
                        <SettingsSelect
                            class="groups-overlay-visibility"
                            label={$t({defaultMessage: "Which groups to show"})}
                            value={visibility()}
                            options={[
                                {value: "active", label: $t({defaultMessage: "Active groups"})},
                                {
                                    value: "deactivated",
                                    label: $t({defaultMessage: "Deactivated groups"}),
                                },
                                {
                                    value: "all",
                                    label: $t({defaultMessage: "Active and deactivated"}),
                                },
                            ]}
                            on_change={(value) => {
                                set_visibility(
                                    value === "deactivated" || value === "all" ? value : "active",
                                );
                            }}
                        />
                    </Show>
                </div>
            </div>
            <Show when={error()}>
                {(message) => (
                    <p class="channels-overlay-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show
                when={groups().length > 0}
                fallback={
                    <div class="channels-overlay-empty">
                        <p class="channels-overlay-empty-message">{empty_message()}</p>
                        <Show
                            when={
                                filter().trim() === "" &&
                                props.tab === "your" &&
                                get_tab_groups(state, "all").length > 0
                            }
                        >
                            <a class="channels-overlay-empty-link" href={groups_tab_hash("all")}>
                                {$t({defaultMessage: "View all groups"})}
                            </a>
                        </Show>
                    </div>
                }
            >
                <ul
                    class="channels-overlay-list groups-overlay-list"
                    data-lazy-scroller=""
                    aria-label={$t({defaultMessage: "User groups"})}
                >
                    <LazyRows
                        each={groups()}
                        row_key={(group) => group.id}
                        always_draw={(group) => group.id === props.active_group?.id}
                        as="li"
                    >
                        {(group, index) => (
                            <GroupRow
                                group={group()}
                                position={index() + 1}
                                list_size={groups().length}
                                is_active={group().id === props.active_group?.id}
                                on_error={set_error}
                            />
                        )}
                    </LazyRows>
                </ul>
            </Show>
        </div>
    );
}

// The tab a group's link shows it in, as the web app's change_state.
function tab_for_group(group: UserGroup, is_member: boolean): GroupsTab {
    if (group.is_system_group) {
        return "roles";
    }
    return is_member ? "your" : "all";
}

function GroupsDialog(props: {route: GroupsRoute; on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const can_create = (): boolean => can_create_user_groups(state);
    const is_creating = (): boolean => props.route.kind === "new" && can_create();
    const active_group = createMemo((): UserGroup | undefined =>
        props.route.kind === "group" ? state.user_groups[props.route.group_id] : undefined,
    );
    // The tab is chosen when the group is, so that joining or leaving
    // it does not move it to another tab.
    const tab = createMemo(
        (): GroupsTab => {
            const route = props.route;
            if (route.kind === "list") {
                return route.tab;
            }
            const group = active_group();
            return group === undefined
                ? "your"
                : tab_for_group(group, is_user_in_group(group.id, state.current_user_id, state));
        },
        {equals: (a, b) => a === b},
    );
    const shows_right_pane = (): boolean => is_creating() || active_group() !== undefined;
    let dialog: HTMLDialogElement | undefined;
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay: () => dialog,
        run() {
            props.on_close();
            return true;
        },
    });
    return (
        <Modal
            class={[
                "channels-overlay",
                "groups-overlay",
                {"channels-overlay-detail-open": shows_right_pane()},
            ]}
            labelled_by={title_id}
            on_open={(element) => {
                dialog = element;
            }}
            on_close={props.on_close}
        >
            <div class="channels-overlay-panel">
                <header class="channels-overlay-header">
                    <Show when={shows_right_pane()}>
                        <OverlayBackLink
                            href={groups_tab_hash(tab())}
                            label={$t({defaultMessage: "Back to the list of groups"})}
                        />
                    </Show>
                    <h2 id={title_id} class="channels-overlay-title">
                        {$t({defaultMessage: "User groups"})}
                    </h2>
                    <Show when={can_create() && !is_creating()}>
                        <ButtonLink
                            variant="primary"
                            class="channels-overlay-create"
                            href={new_group_hash}
                        >
                            <PlusIcon class="channels-overlay-create-icon" />
                            {$t({defaultMessage: "Create user group"})}
                        </ButtonLink>
                    </Show>
                    <button
                        type="button"
                        class="channels-overlay-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="channels-overlay-close-icon" />
                    </button>
                </header>
                <div class="groups-overlay-body">
                    <GroupList tab={tab()} active_group={active_group()} />
                    <div class="groups-overlay-right">
                        <Switch
                            fallback={
                                <div class="channels-overlay-empty groups-overlay-nothing-selected">
                                    <p class="channels-overlay-empty-message">
                                        {props.route.kind === "group"
                                            ? $t({defaultMessage: "This group does not exist."})
                                            : $t({
                                                  defaultMessage:
                                                      "Select a group to see its settings.",
                                              })}
                                    </p>
                                    <UpgradeBanner />
                                    <Show
                                        when={can_create()}
                                        fallback={
                                            <p class="groups-overlay-permission-text">
                                                {$t({
                                                    defaultMessage:
                                                        "You do not have permission to create user groups.",
                                                })}
                                            </p>
                                        }
                                    >
                                        <ButtonLink variant="primary" href={new_group_hash}>
                                            {$t({defaultMessage: "Create user group"})}
                                        </ButtonLink>
                                    </Show>
                                </div>
                            }
                        >
                            <Match when={is_creating()}>
                                <div class="groups-overlay-create">
                                    <h3 class="group-settings-name">
                                        {$t({defaultMessage: "Create user group"})}
                                    </h3>
                                    <CreateGroupForm />
                                </div>
                            </Match>
                            <Match when={props.route.kind === "group" ? active_group() : undefined}>
                                {(group) => (
                                    // Another group starts anew, without
                                    // the unsaved changes of this one.
                                    <Show when={group().id} keyed>
                                        <GroupSettings
                                            group={group()}
                                            tab={
                                                props.route.kind === "group"
                                                    ? props.route.settings_tab
                                                    : "general"
                                            }
                                        />
                                    </Show>
                                )}
                            </Match>
                        </Switch>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

// Shows the overlay while the location is one of its URLs. It is
// always mounted, to remember the view behind the overlay. As in the
// web app, guests have no user groups overlay.
export function GroupsOverlay(): JSX.Element {
    const {state} = use_app();
    const overlay_hash = create_overlay_hash((hash) => parse_groups_hash(hash) !== undefined);
    const route = createMemo(() => parse_groups_hash(overlay_hash.hash() ?? ""), {
        equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    });
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
    createEffect(
        () => route() !== undefined && is_guest(),
        (guest_route) => {
            if (guest_route) {
                overlay_hash.leave();
            }
        },
    );
    return (
        <Show when={is_guest() ? undefined : route()}>
            {(current) => <GroupsDialog route={current()} on_close={overlay_hash.leave} />}
        </Show>
    );
}
