// "Check a person": which of a channel's permissions one person has.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import {Chooser, ChooserPersonRow} from "../controls/chooser.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {build_people_matcher} from "../people.ts";
import {Popover} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {User} from "../state/types.ts";
import {compare_permission_holders, rank_members} from "../typeahead/member_ranking.ts";
import {clean_query_lowercase} from "../typeahead/typeahead.ts";
import {role_name} from "../user_roles.ts";

import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

const LIST_WIDTH_PX = 320;

export type PersonCheck = {
    // The permissions the person has.
    allowed_names: ReadonlySet<ChannelGroupSettingName>;
    // Whole sentences about what the permissions do not explain.
    notes: readonly string[];
};

export function ChannelPersonCheck(props: {
    person: User | undefined;
    // Undefined until the channel's subscribers are loaded.
    check: PersonCheck | undefined;
    // Whether they could not be loaded.
    has_failed: boolean;
    permission_count: number;
    on_change: (user_id: number | undefined) => void;
}): JSX.Element {
    const {state} = use_app();
    const [is_open, set_is_open] = createSignal(false);
    let button: HTMLButtonElement | undefined;
    function find_people(text: string): User[] {
        const query = clean_query_lowercase(text.trim());
        const matches = build_people_matcher(query);
        return rank_members({
            query,
            groups: [],
            users: Object.values(plain_users(state))
                .filter((user) => user.is_active && !user.is_bot && matches(user))
                .map((user) => ({type: "user", user})),
            compare: compare_permission_holders,
        }).flatMap((item) => (item.type === "user" ? [item.user] : []));
    }
    return (
        <div class="channel-person-check">
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="field-input field-select channel-person-check-button"
                aria-label={
                    props.person === undefined
                        ? $t({defaultMessage: "Check a person"})
                        : $t(
                              {defaultMessage: "Check a person: {name}"},
                              {name: props.person.full_name},
                          )
                }
                aria-haspopup="dialog"
                aria-expanded={is_open() ? "true" : "false"}
                onClick={() => {
                    set_is_open((open) => !open);
                }}
            >
                <span dir="auto" class="channel-person-check-name">
                    {props.person?.full_name ?? $t({defaultMessage: "Check a person"})}
                </span>
            </button>
            <Show when={is_open() && button}>
                {(anchor) => (
                    <Popover
                        anchor={anchor()}
                        placement="bottom-end"
                        keeps_anchor_in_view={true}
                        label={$t({defaultMessage: "Check a person"})}
                        role="dialog"
                        class="chooser-popover"
                        on_close={() => {
                            set_is_open(false);
                        }}
                    >
                        <Chooser<User>
                            find={find_people}
                            label={$t({defaultMessage: "Users"})}
                            field_label={$t({defaultMessage: "Filter users"})}
                            width={LIST_WIDTH_PX}
                            is_chosen={(user) => user.user_id === props.person?.user_id}
                            on_choose={(user) => {
                                set_is_open(false);
                                anchor().focus({preventScroll: true});
                                props.on_change(user.user_id);
                            }}
                            render_option={(user) => <ChooserPersonRow user={user} />}
                        />
                    </Popover>
                )}
            </Show>
            <Show when={props.person}>
                {(person) => (
                    <>
                        <IconButton
                            label={$t({defaultMessage: "Stop checking"})}
                            icon={CloseIcon}
                            size="bar"
                            onClick={() => {
                                props.on_change(undefined);
                            }}
                        />
                        <p class="channel-person-check-result" role="status">
                            <Show
                                when={props.check}
                                fallback={
                                    props.has_failed
                                        ? $t({defaultMessage: "Could not load the subscribers."})
                                        : $t({defaultMessage: "Loading…"})
                                }
                            >
                                {(check) => (
                                    <>
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "{name} ({role}) may do {allowed_count, number} of these {permission_count, number} things, by the choices here and the organization's settings.",
                                            },
                                            {
                                                name: person().full_name,
                                                role: role_name(person().role),
                                                allowed_count: check().allowed_names.size,
                                                permission_count: props.permission_count,
                                            },
                                        )}
                                        <For each={check().notes}>{(note) => ` ${note}`}</For>
                                    </>
                                )}
                            </Show>
                        </p>
                    </>
                )}
            </Show>
        </div>
    );
}
