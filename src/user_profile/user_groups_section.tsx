// The groups part of the user profile, as zulip/zulip's
// user_profile.ts and user_group_list_item.hbs (Apache-2.0): the
// user's groups, with a filter of a long list, and the controls to change them that
// the current user may use.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import {UserGroupIcon} from "../icons.tsx";
import {create_pending_ids} from "../pending_ids.ts";
import {CardButton} from "../popovers/card_button.tsx";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {
    AddControl,
    ListHeader,
    NoticeView,
    RemoveButton,
    ShowAllButton,
    create_notice,
    create_shown_rows,
} from "./profile_list_parts.tsx";
import {groups_to_join, user_group_rows} from "./user_profile_data.ts";

export function UserGroupsSection(props: {user: User}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const {notice, show} = create_notice();
    const removals = create_pending_ids();
    const is_me = (): boolean => user().user_id === state.current_user_id;
    const rows = createMemo(() => user_group_rows(state, user()));
    const {filter, set_filter, has_filter, shown, hidden_count, show_all} = create_shown_rows(
        rows,
        (row) => row.group.name,
    );
    const to_join = createMemo(() => groups_to_join(state, user()));

    async function remove(group_id: number): Promise<void> {
        show(undefined);
        await removals.run(group_id, async () => {
            try {
                await actions.set_user_group_member(group_id, user().user_id, false);
            } catch (error) {
                show({kind: "error", text: error_text(error)});
            }
        });
    }

    async function add(group_id: number): Promise<boolean> {
        show(undefined);
        const group_name = state.user_groups[group_id]?.name ?? "";
        try {
            await actions.set_user_group_member(group_id, user().user_id, true);
            show({kind: "success", text: $t({defaultMessage: "Added successfully!"})});
            return true;
        } catch (error) {
            show({
                kind: "error",
                text: is_me()
                    ? $t(
                          {defaultMessage: "Error joining {group_name}: {error}"},
                          {group_name, error: error_text(error)},
                      )
                    : $t(
                          {defaultMessage: "Error adding user to {group_name}: {error}"},
                          {group_name, error: error_text(error)},
                      ),
            });
            return false;
        }
    }

    function subgroup_title(name: string, subgroups: string[]): string {
        const subgroups_name = subgroups.join(", ");
        return is_me()
            ? $t(
                  {
                      defaultMessage:
                          "You are a member of {name} because you are a member of a subgroup ({subgroups_name}).",
                  },
                  {name, subgroups_name},
              )
            : $t(
                  {
                      defaultMessage:
                          "This user is a member of {name} because they are a member of a subgroup ({subgroups_name}).",
                  },
                  {name, subgroups_name},
              );
    }

    return (
        <section class="user-profile-section user-profile-groups">
            <ListHeader
                title={$t({defaultMessage: "User groups"})}
                count={rows().length}
                filter={has_filter() ? filter() : undefined}
                on_filter={set_filter}
            />
            <NoticeView notice={notice()} />
            <div class="user-profile-card">
                <Show
                    when={shown().length > 0}
                    fallback={
                        <p class="user-profile-list-empty">
                            {filter().trim() === ""
                                ? $t({defaultMessage: "Not a member of any groups."})
                                : $t({defaultMessage: "No matching user groups"})}
                        </p>
                    }
                >
                    <ul
                        class="user-profile-list"
                        aria-label={$t({defaultMessage: "Group membership"})}
                    >
                        <For each={shown()} keyed={(row) => row.group.id}>
                            {(row) => (
                                <li class="user-profile-row" data-group-id={row().group.id}>
                                    <CardButton
                                        class="user-profile-row-link"
                                        card={{kind: "user_group", group_id: row().group.id}}
                                    >
                                        <span class="user-profile-row-icon">
                                            <UserGroupIcon class="channel-sign" />
                                        </span>
                                        <span class="user-profile-row-text">
                                            <span dir="auto" class="user-profile-row-name">
                                                {row().group.name}
                                            </span>
                                            <Show when={row().group.description !== ""}>
                                                <span
                                                    dir="auto"
                                                    class="user-profile-row-description"
                                                >
                                                    {row().group.description}
                                                </span>
                                            </Show>
                                        </span>
                                    </CardButton>
                                    <Show when={row().can_remove}>
                                        <RemoveButton
                                            label={$t({defaultMessage: "Remove"})}
                                            title={
                                                row().is_direct_member
                                                    ? undefined
                                                    : subgroup_title(
                                                          row().group.name,
                                                          row().via_subgroups,
                                                      )
                                            }
                                            disabled={!row().is_direct_member}
                                            pending={removals.is_pending(row().group.id)}
                                            on_click={() => {
                                                void remove(row().group.id);
                                            }}
                                        />
                                    </Show>
                                </li>
                            )}
                        </For>
                    </ul>
                </Show>
                <Show when={hidden_count() > 0}>
                    <ShowAllButton count={hidden_count()} on_click={show_all} />
                </Show>
            </div>
            <Show when={to_join().length > 0}>
                <AddControl
                    heading={$t(
                        {defaultMessage: "Add {full_name} to groups"},
                        {full_name: user().full_name},
                    )}
                    placeholder={$t({defaultMessage: "Select a group"})}
                    button_label={$t({defaultMessage: "Add"})}
                    options={to_join().map((group) => ({id: group.id, name: group.name}))}
                    on_add={add}
                />
            </Show>
        </section>
    );
}
