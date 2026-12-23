// Asks before deactivating a group, and tells where a group that can't
// be deactivated is in use.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {ApiError} from "../api/client.ts";
import {UserError} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import type {UserGroup} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import {group_edit_hash} from "./groups_route.ts";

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
function GroupInUseText(props: {
    group: UserGroup;
    in_use: GroupInUse;
    on_follow: () => void;
}): JSX.Element {
    const {state} = use_app();
    const supergroups = (): UserGroup[] =>
        (props.in_use.supergroup_ids ?? [])
            .map((group_id) => state.user_groups[group_id])
            .filter((group) => group !== undefined);
    return (
        <div class="group-settings-in-use" role="alert">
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
                        <a
                            href={group_edit_hash(props.group, "permissions")}
                            onClick={() => {
                                props.on_follow();
                            }}
                        >
                            {$t({defaultMessage: "View permissions"})}
                        </a>
                    </>
                }
            >
                <p>
                    {$t_jsx(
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
                                            <a
                                                href={group_edit_hash(supergroup, "members")}
                                                onClick={() => {
                                                    props.on_follow();
                                                }}
                                            >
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

export function DeactivateGroupDialog(props: {
    group: UserGroup;
    on_close: () => void;
}): JSX.Element {
    const {actions} = use_app();
    const [in_use, set_in_use] = createSignal<GroupInUse>();
    return (
        <SettingsDialog
            title={$t(
                {defaultMessage: "Deactivate {group_name}?"},
                {group_name: get_display_group_name(props.group.name)},
            )}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_variant="danger"
            submit_disabled={in_use() !== undefined}
            on_submit={async () => {
                try {
                    await actions.deactivate_user_group(props.group.id);
                } catch (error) {
                    const objection = group_in_use(error);
                    if (objection === undefined) {
                        throw error;
                    }
                    set_in_use(objection);
                    throw new UserError("");
                }
            }}
            on_close={props.on_close}
        >
            <p>{$t({defaultMessage: "You can always reactivate this group later."})}</p>
            <Show when={in_use()}>
                {(objection) => (
                    <GroupInUseText
                        group={props.group}
                        in_use={objection()}
                        on_follow={props.on_close}
                    />
                )}
            </Show>
        </SettingsDialog>
    );
}
