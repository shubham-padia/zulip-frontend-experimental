// Who has a permission, as a sentence, such as "Moderators and Tom can
// add emoji.", with how many people that is. Each name opens the
// chooser of the roles, groups and people that have it.

import "./permission_rule.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {HelpLink} from "../controls/help_link.tsx";
import {$t, $t_parts, intl, is_translated} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {people_count_text} from "../people.ts";
import {Popover} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_setting_members} from "../state/group_setting_value.ts";
import {plain_user_groups, plain_users} from "../state/plain_state.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";

import {PermissionChooser} from "./permission_chooser.tsx";
import type {PermissionHolder} from "./permission_holders.ts";
import {
    NOBODY_KEY,
    count_holders,
    permission_holders,
    value_without_guests,
} from "./permission_holders.ts";

// The names after these are a number. A single one more would take no
// more room than the number.
const SHOWN_NAMES = 5;
const MORE_KEY = "more";
const ADD_KEY = "add";

// A message with {who}, such as "{who} can create groups.", which may
// have <i> tags.
export type PermissionSentence = {defaultMessage: string};

// Those who have a permission through another setting or their role.
export type OtherHolders = {
    // In the place of "Nobody", such as "Only administrators".
    only: string;
    // Below the sentence, where the setting names somebody.
    also: string;
};

export type PermissionRuleProps = {
    sentence: PermissionSentence;
    // Zulip's name of the setting, such as "Who can create groups", for
    // screen readers and languages without the sentence.
    label: string;
    value: GroupSettingValue;
    config: GroupPermissionSettingConfig;
    on_change: (value: GroupSettingValue) => void;
    disabled: boolean;
    // Whether the server lets no guest use the permission, whatever the
    // setting says.
    refuses_guests?: boolean;
    // Who else has the permission, whomever the setting names.
    others?: OtherHolders | undefined;
    // The group whose permission it is, if it is one of a group.
    permission_group?: UserGroup | undefined;
    help_url?: string | undefined;
    // After the sentence, such as whether one person has the permission.
    mark?: JSX.Element;
    // Why it can't be changed, if there is more to say.
    tooltip?: string | undefined;
};

export function PermissionRule(props: PermissionRuleProps): JSX.Element {
    const {state} = use_app();
    const config = (): GroupPermissionSettingConfig =>
        props.refuses_guests === true
            ? {...props.config, allow_everyone_group: false}
            : props.config;
    const shown_value = createMemo(() =>
        props.refuses_guests === true ? value_without_guests(props.value, state) : props.value,
    );
    const nobody_text = (): string => props.others?.only ?? $t({defaultMessage: "Nobody"});
    const holders = createMemo((): PermissionHolder[] => {
        const all = permission_holders(shown_value(), state);
        if (all.length === 0) {
            return [{key: NOBODY_KEY, name: nobody_text()}];
        }
        if (all.length <= SHOWN_NAMES + 1) {
            return all;
        }
        return [
            ...all.slice(0, SHOWN_NAMES),
            {
                key: MORE_KEY,
                name: $t({defaultMessage: "{count} more"}, {count: all.length - SHOWN_NAMES}),
            },
        ];
    });
    const keys = createMemo(() => holders().map((holder) => holder.key));
    const name_of = (key: string): string =>
        holders().find((holder) => holder.key === key)?.name ?? "";
    // What the language puts after each name, such as ", " or " and ".
    const separators = createMemo(() => {
        const result: string[] = [];
        const parts = intl.formatListToParts(keys().map(() => "name"));
        for (const part of parts) {
            if (part.type === "element") {
                result.push("");
            } else {
                result.push(`${result.pop() ?? ""}${part.value}`);
            }
        }
        return result;
    });
    const people_count = createMemo((): number | undefined =>
        keys()[0] === NOBODY_KEY
            ? undefined
            : count_holders(
                  shown_value(),
                  {users: plain_users(state), user_groups: plain_user_groups(state)},
                  config().allow_everyone_group,
              ),
    );

    // Nobody is left to add to everyone.
    const everyone = (): string =>
        config().allow_everyone_group ? "role:everyone" : "role:members";
    const also_text = (): string | undefined =>
        keys()[0] === NOBODY_KEY ||
        get_group_setting_members(shown_value(), state).group_ids.some(
            (group_id) => state.user_groups[group_id]?.name === everyone(),
        )
            ? undefined
            : props.others?.also;

    let text: HTMLDivElement | undefined;
    // The name that the chooser opened from, or the one chosen last,
    // which may have taken its place.
    const [open_key, set_open_key] = createSignal<string>();
    const is_open = (): boolean => open_key() !== undefined && !props.disabled;
    const close = (): void => {
        set_open_key(undefined);
    };
    const toggle = (key: string): void => {
        set_open_key((current) => (current === undefined ? key : undefined));
    };
    function focus_name(key: string | undefined): void {
        const buttons = [...(text?.querySelectorAll<HTMLElement>("[data-key]") ?? [])];
        (buttons.find((button) => button.dataset["key"] === key) ?? buttons[0])?.focus({
            preventScroll: true,
        });
    }

    const who = (): JSX.Element => (
        <span class="permission-rule-who">
            <For each={keys()}>
                {(key, index) => (
                    <>
                        <Show
                            when={!props.disabled}
                            fallback={
                                <strong dir="auto" class="permission-rule-name">
                                    {name_of(key)}
                                </strong>
                            }
                        >
                            <button
                                type="button"
                                dir="auto"
                                class={[
                                    "permission-rule-name permission-rule-button",
                                    {"is-open": open_key() === key},
                                ]}
                                data-key={key}
                                aria-haspopup="dialog"
                                aria-expanded={open_key() === key ? "true" : "false"}
                                onClick={() => {
                                    toggle(key);
                                }}
                            >
                                {name_of(key)}
                            </button>
                        </Show>
                        {separators()[index()]}
                    </>
                )}
            </For>
            <Show when={!props.disabled && keys().length > 1}>
                <button
                    type="button"
                    class="permission-rule-add"
                    aria-label={$t({defaultMessage: "Add roles, groups or users"})}
                    data-tooltip={$t({defaultMessage: "Add roles, groups or users"})}
                    data-key={ADD_KEY}
                    aria-haspopup="dialog"
                    aria-expanded={open_key() === ADD_KEY ? "true" : "false"}
                    onClick={() => {
                        toggle(ADD_KEY);
                    }}
                >
                    <PlusIcon class="permission-rule-add-icon" />
                </button>
            </Show>
        </span>
    );
    const sentence = createMemo((): JSX.Element =>
        is_translated(props.sentence.defaultMessage)
            ? $t_parts<JSX.Element>(props.sentence, {
                  who: who(),
                  i: (chunks) => <i>{chunks}</i>,
              })
            : $t_parts<JSX.Element>(
                  {defaultMessage: "{permission}: {who}"},
                  {permission: props.label, who: who()},
              ),
    );

    return (
        <div
            class="permission-rule"
            role="group"
            aria-label={props.label}
            data-tooltip={props.tooltip}
        >
            <div
                ref={(element) => {
                    text = element;
                }}
                class="permission-rule-text"
                // A press outside closes the chooser, but not one on
                // what it is anchored to.
                onClick={(event) => {
                    if (!(event.target instanceof Element && event.target.closest("button"))) {
                        close();
                    }
                }}
            >
                <p class="permission-rule-sentence">
                    {sentence()}
                    <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                    {props.mark}
                </p>
                <Show when={people_count()}>
                    <p class="permission-rule-count">{people_count_text(people_count() ?? 0)}</p>
                </Show>
                <Show when={also_text()}>
                    {(text_of_others) => <p class="permission-rule-count">{text_of_others()}</p>}
                </Show>
            </div>
            <Show when={is_open() && text}>
                {(anchor) => (
                    <Popover
                        anchor={anchor()}
                        placement="bottom-start"
                        keeps_anchor_in_view={true}
                        label={props.label}
                        role="dialog"
                        class="permission-chooser-popover"
                        on_close={close}
                        return_focus={() => {
                            const key = open_key();
                            queueMicrotask(() => {
                                focus_name(key);
                            });
                        }}
                    >
                        <PermissionChooser
                            value={shown_value()}
                            config={config()}
                            nobody_text={nobody_text()}
                            permission_group={props.permission_group}
                            width={anchor().offsetWidth}
                            on_change={(value, key) => {
                                set_open_key(key);
                                props.on_change(value);
                            }}
                        />
                    </Popover>
                )}
            </Show>
        </div>
    );
}
