// The members of a group or the subscribers of a channel, under one
// field that finds them and adds others: what is typed lists who is
// not in yet, with a button to add them, and then who is in. Those
// added or removed stay in view, with a button to undo it, until the
// list is left.

import "./member_finder.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {Button} from "../controls/button.tsx";
import {$t, intl, is_translated} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {item_key, items_from_text} from "../pills/pill_text.ts";
import {SettingsIconButton} from "../settings/controls/settings_icon_button.tsx";
import type {GroupPillSuggestion} from "../settings/group_pills.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {MatchedQuery} from "../typeahead/matched_text.tsx";
import {LazyRows} from "../views/lazy_rows.tsx";

import {
    FinderRow,
    finder_entry,
    finder_entry_name,
    finder_entry_user_ids,
} from "./member_finder_rows.tsx";
import type {Member} from "./members.ts";
import {
    compare_members,
    make_members,
    member_key,
    member_matches_apart_from_domain,
} from "./members.ts";

// How many of those to add show at first. Typing more finds the others
// sooner than a longer list.
const SHOWN_CANDIDATES = 5;

function has_members(item: GroupPillSuggestion): boolean {
    return (
        item.type === "user_group" &&
        item.group.members.length + item.group.direct_subgroup_ids.length > 0
    );
}

export type AddedMemberIds = {user_ids: number[]; group_ids: number[]};

// What came of adding members. The lines tell it in words, for a
// group or channel that stands for several people. The notice shows for
// people too.
export type AddMembersResult = AddedMemberIds & {lines: string[]; notice?: string};

// Something that was added, for the list of what was added just now.
type Addition = AddedMemberIds & {key: string; item: GroupPillSuggestion; lines: string[]};

function item_name(item: GroupPillSuggestion): string {
    return finder_entry_name(finder_entry(item));
}

function RowButton(props: {
    variant: "secondary" | "quiet";
    // The id of the name that the button is for, which screen readers
    // say after the button's text.
    subject_id?: string;
    // It takes no clicks, but keeps the focus.
    busy?: boolean;
    disabled?: boolean;
    class?: string;
    on_click: () => void;
    children: JSX.Element;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <Button
            id={id}
            variant={props.variant}
            size="small"
            class={props.class}
            aria-labelledby={
                props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
            }
            aria-disabled={props.busy === true ? "true" : undefined}
            disabled={props.disabled}
            onClick={() => {
                if (props.busy !== true) {
                    props.on_click();
                }
            }}
        >
            {props.children}
        </Button>
    );
}

// Removes a member, and once they are removed, puts them back.
function MemberRowButton(props: {
    name_id: string;
    is_removed: boolean;
    remove_label: string;
    can_remove: boolean;
    is_removing: boolean;
    on_remove: () => void;
    can_restore: boolean;
    is_restoring: boolean;
    on_restore: () => void;
}): JSX.Element {
    let wrapper: HTMLElement | undefined;
    let was_clicked = false;
    // The focus goes along when one button takes the other's place.
    createEffect(
        () => props.is_removed,
        () => {
            const focused = document.activeElement;
            if (was_clicked && (focused === null || focused === document.body)) {
                wrapper?.querySelector("button")?.focus();
            }
            was_clicked = false;
        },
        {defer: true},
    );
    return (
        <span
            ref={(element) => {
                wrapper = element;
            }}
            class="member-finder-buttons"
        >
            <Show
                when={props.is_removed}
                fallback={
                    <Show when={props.can_remove}>
                        <SettingsIconButton
                            class="member-finder-remove"
                            icon={CloseIcon}
                            intent="danger"
                            label={props.remove_label}
                            subject_id={props.name_id}
                            disabled={props.is_removing}
                            on_click={() => {
                                was_clicked = true;
                                props.on_remove();
                            }}
                        />
                    </Show>
                }
            >
                <Show when={props.can_restore}>
                    <RowButton
                        variant="quiet"
                        subject_id={props.name_id}
                        busy={props.is_restoring}
                        on_click={() => {
                            was_clicked = true;
                            props.on_restore();
                        }}
                    >
                        {$t({defaultMessage: "Undo"})}
                    </RowButton>
                </Show>
            </Show>
        </span>
    );
}

export function MemberFinder(props: {
    // For screen readers.
    label: string;
    user_ids: Iterable<number>;
    group_ids?: readonly number[];
    // Those who may change the group or channel.
    manager_ids: ReadonlySet<number>;
    // Whether a group is added as such, rather than its members.
    takes_groups?: boolean;
    can_add: boolean;
    // Who may be added for what is typed.
    suggest: (query: string) => readonly GroupPillSuggestion[];
    // Adds people, or one group or channel. A rejection shows its text.
    on_add: (
        items: readonly GroupPillSuggestion[],
        options: {in_place_of_group: boolean},
    ) => Promise<AddMembersResult>;
    // Takes out again who was just added.
    can_undo_add: (added: AddedMemberIds) => boolean;
    on_undo_add: (added: AddedMemberIds) => Promise<void>;
    remove_label: string;
    can_remove: (member: Member) => boolean;
    is_removing: (member: Member) => boolean;
    // May ask first.
    on_remove: (member: Member) => void;
    can_restore: (member: Member) => boolean;
    on_restore: (member: Member) => Promise<void>;
    // The headings and texts that name what the members are in.
    not_in_text: string;
    in_text: string;
    nobody_called_text: (query: string) => string;
    empty_text: string;
    // Between the field and the lists.
    children?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const [text, set_text] = createSignal("");
    const [shows_all_candidates, set_shows_all_candidates] = createSignal(false);
    // The row that Enter adds: one the arrow keys went to, "none" once
    // something was added, so that a second Enter adds nobody else, or
    // else the first.
    const [chosen_key, set_chosen_key] = createSignal<string>();
    const [adding, set_adding] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const [notice, set_notice] = createSignal<string>();
    const [additions, set_additions] = createSignal<readonly Addition[]>([]);
    // What was added since the user last typed.
    const [latest_keys, set_latest_keys] = createSignal<ReadonlySet<string>>(new Set());
    // Those whom the user asked to remove. They are gone once they are
    // no longer among the members, and back once they are again.
    const [to_remove, set_to_remove] = createSignal<ReadonlyMap<string, Member>>(new Map());
    // The rows whose "Undo" was clicked.
    const [undoing, set_undoing] = createSignal<ReadonlySet<string>>(new Set());
    let finder: HTMLDivElement | undefined;
    let input: HTMLInputElement | undefined;

    const query = (): string => text().trim();
    // A group can be asked for with "@", as in a message.
    const name_query = (): string => query().replace(/^@/, "");

    const members = createMemo(() => make_members(props, state));
    const member_keys = createMemo(() => new Set(members().map((member) => member_key(member))));

    // Several names or emails between commas, as pasted from a list. Each
    // goes through everyone, so it is looked up only once.
    const suggestions_by_name = new Map<string, readonly GroupPillSuggestion[]>();
    function suggest_once(name: string): readonly GroupPillSuggestion[] {
        const known = suggestions_by_name.get(name);
        if (known !== undefined) {
            return known;
        }
        const suggestions = props.suggest(name);
        suggestions_by_name.set(name, suggestions);
        return suggestions;
    }
    const found_by_name = createMemo(() => {
        const names = query();
        if (!props.can_add || !names.includes(",")) {
            suggestions_by_name.clear();
            return undefined;
        }
        return untrack(() =>
            suggest_once(names).length > 0
                ? undefined
                : items_from_text(
                      names,
                      suggest_once,
                      (user_id) => state.users[user_id]?.full_name,
                  ),
        );
    });
    const named = createMemo(() => {
        const found = found_by_name();
        const items = found?.items.filter((item) => !member_keys().has(item_key(item))) ?? [];
        return found === undefined || items.length === 0 ? undefined : {items, rest: found.rest};
    });

    const adds_several = (item: GroupPillSuggestion): boolean =>
        item.type === "channel" || (item.type === "user_group" && props.takes_groups !== true);

    // Whether all of a group or channel that was added just now are in,
    // so that nobody of it is left to add.
    const is_all_added = (item: GroupPillSuggestion): boolean =>
        adds_several(item) &&
        listed_as_added().has(item_key(item)) &&
        finder_entry_user_ids(finder_entry(item), state).every(
            (user_id) =>
                member_keys().has(`user:${user_id}`) || state.users[user_id]?.is_active === false,
        );

    // Those who are added one by one come first, and people before bots:
    // Enter never adds a whole channel that merely sounds like a person,
    // nor a person's bot.
    const candidates = createMemo((): readonly GroupPillSuggestion[] => {
        if (!props.can_add || query() === "") {
            return [];
        }
        const found = (named()?.items ?? props.suggest(query())).filter((item) => {
            const entry = finder_entry(item);
            // Those just removed have a row with "Undo" already.
            if (to_remove().has(item_key(item)) && named() === undefined) {
                return false;
            }
            if (is_all_added(item)) {
                return false;
            }
            return (
                entry.type === "channel" ||
                named() !== undefined ||
                member_matches_apart_from_domain(entry, name_query())
            );
        });
        const place = (item: GroupPillSuggestion): number => {
            if (adds_several(item)) {
                return 2;
            }
            return item.type === "user" && item.user.is_bot ? 1 : 0;
        };
        return found.toSorted((a, b) => place(a) - place(b));
    });
    const shown_candidates = (): readonly GroupPillSuggestion[] =>
        shows_all_candidates() || named() !== undefined
            ? candidates()
            : candidates().slice(0, SHOWN_CANDIDATES);
    const enter_item = createMemo((): GroupPillSuggestion | undefined => {
        if (named() !== undefined) {
            return undefined;
        }
        const chosen = chosen_key();
        if (chosen !== undefined) {
            return shown_candidates().find((item) => item_key(item) === chosen);
        }
        const first = shown_candidates()[0];
        return first === undefined || adds_several(first) ? undefined : first;
    });

    const added_member_keys = (addition: Addition): string[] => [
        ...addition.user_ids.map((id) => `user:${id}`),
        ...addition.group_ids.map((id) => `group:${id}`),
    ];
    // Leaves out who was removed again since.
    const shown_additions = createMemo(() =>
        additions().filter((addition) => {
            const keys = added_member_keys(addition);
            return keys.length === 0 || keys.some((key) => member_keys().has(key));
        }),
    );
    const listed_as_added = createMemo(
        () => new Set(shown_additions().map((addition) => addition.key)),
    );

    // Once something else is typed, only the additions that match it.
    const listed_additions = createMemo(() =>
        shown_additions().filter(({key, item}) => {
            const entry = finder_entry(item);
            return (
                query() === "" ||
                latest_keys().has(key) ||
                (entry.type !== "channel" && member_matches_apart_from_domain(entry, name_query()))
            );
        }),
    );

    const is_removed = (member: Member): boolean => !member_keys().has(member_key(member));
    // Groups stay where they were first, though the server puts one that
    // comes back at the end.
    const group_places = createMemo((places: ReadonlyMap<number, number> = new Map()) => {
        const ids = members().flatMap(({type, id}) => (type === "group" ? id : []));
        const all_ids = [...new Set([...places.keys(), ...ids])];
        return new Map(all_ids.map((id, index) => [id, index]));
    });
    const compare_rows = (a: Member, b: Member): number =>
        a.type === "group" && b.type === "group"
            ? (group_places().get(a.id) ?? 0) - (group_places().get(b.id) ?? 0)
            : compare_members(a, b, state.current_user_id);
    const rows = createMemo((): Member[] => {
        const filter = named() === undefined ? name_query() : "";
        return [...members(), ...[...to_remove().values()].filter((member) => is_removed(member))]
            .filter(
                (member) =>
                    !listed_as_added().has(member_key(member)) &&
                    (filter === "" || member_matches_apart_from_domain(member, filter)),
            )
            .toSorted(compare_rows);
    });
    // Without those listed as added just now.
    const rows_in = createMemo(() => rows().filter((member) => !is_removed(member)));
    const managers_count = createMemo(
        () => rows_in().filter(({type, id}) => type === "user" && props.manager_ids.has(id)).length,
    );

    function change_text(new_text: string): void {
        set_text(new_text);
        set_chosen_key(undefined);
        set_shows_all_candidates(false);
        set_latest_keys(new Set<string>());
        set_error(undefined);
        set_notice(undefined);
    }

    async function run(request: () => Promise<void>): Promise<void> {
        set_error(undefined);
        set_notice(undefined);
        try {
            await request();
        } catch (request_error) {
            set_error(error_text(request_error));
        }
    }

    // One request for people, and one for each group or channel.
    async function add(
        items: readonly GroupPillSuggestion[],
        {in_place_of_group = false, is_named_list = false} = {},
    ): Promise<void> {
        if (adding() || items.length === 0) {
            return;
        }
        set_adding(true);
        const added_text = text();
        const rest = named()?.rest ?? "";
        const people = items.filter((item) => item.type === "user");
        const others = items.filter((item) => item.type !== "user");
        await run(async () => {
            for (const batch of [people, ...others.map((item) => [item])]) {
                if (batch.length === 0) {
                    continue;
                }
                // One after the other, as Zulip's server handles
                // changes to a channel or group.
                const {notice: new_notice, ...result} = await props.on_add(batch, {
                    in_place_of_group,
                });
                set_notice((current) => new_notice ?? current);
                const new_additions = batch.map((item): Addition =>
                    item.type === "user"
                        ? {
                              key: item_key(item),
                              item,
                              user_ids: [item.user.user_id],
                              group_ids: [],
                              lines: [],
                          }
                        : {key: item_key(item), item, ...result},
                );
                const keys = new Set(new_additions.map((addition) => addition.key));
                // Undo takes out all that came of a group added twice.
                set_additions((current) => [
                    ...new_additions.map((addition) => {
                        const earlier = current.find(({key}) => key === addition.key);
                        // The second time may have added nobody.
                        if (
                            earlier !== undefined &&
                            addition.user_ids.length + addition.group_ids.length === 0
                        ) {
                            return earlier;
                        }
                        return {
                            ...addition,
                            user_ids: [
                                ...new Set([...(earlier?.user_ids ?? []), ...addition.user_ids]),
                            ],
                            group_ids: [
                                ...new Set([...(earlier?.group_ids ?? []), ...addition.group_ids]),
                            ],
                        };
                    }),
                    ...current.filter((addition) => !keys.has(addition.key)),
                ]);
            }
        });
        set_adding(false);
        // The user may have typed on meanwhile.
        if (text() === added_text) {
            if (error() === undefined) {
                if (is_named_list) {
                    const shown_notice = notice();
                    change_text(rest);
                    set_notice(shown_notice);
                }
                set_chosen_key("none");
                set_latest_keys(new Set(items.map((item) => item_key(item))));
            }
            flush();
            input?.focus();
            input?.select();
        }
    }

    async function undo(key: string, request: () => Promise<void>): Promise<void> {
        set_undoing((current) => new Set([...current, key]));
        await run(request);
        set_undoing((current) => new Set([...current].filter((other) => other !== key)));
    }

    async function restore(member: Member): Promise<void> {
        await undo(member_key(member), async () => props.on_restore(member));
    }

    async function undo_addition(addition: Addition): Promise<void> {
        const user_ids = addition.user_ids.filter((id) => member_keys().has(`user:${id}`));
        const group_ids = addition.group_ids.filter((id) => member_keys().has(`group:${id}`));
        await undo(addition.key, async () => {
            await props.on_undo_add({user_ids, group_ids});
            set_additions((current) => current.filter(({key}) => key !== addition.key));
            set_latest_keys(new Set<string>());
        });
        input?.focus();
    }

    function remove(member: Member): void {
        set_error(undefined);
        set_to_remove((current) => new Map([...current, [member_key(member), member]]));
        props.on_remove(member);
    }

    function move_choice(offset: 1 | -1): void {
        const items = shown_candidates();
        const current = enter_item();
        const index = current === undefined ? -1 : items.indexOf(current);
        const next = items[index === -1 && offset === -1 ? items.length - 1 : index + offset];
        if (next !== undefined) {
            set_chosen_key(item_key(next));
        }
    }

    function on_field_key(event: KeyboardEvent): void {
        if (event.target !== input || event.isComposing || candidates().length === 0) {
            return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            move_choice(event.key === "ArrowDown" ? 1 : -1);
        }
    }

    // What was found may be below the edge of the window, under the hint
    // and the choices between it and the field. A text, so that the list
    // stays where it is when others join or leave.
    createEffect(
        () => (query() === "" ? "" : `${chosen_key() ?? ""} ${query()}`),
        (search) => {
            if (search === "") {
                return;
            }
            const row =
                finder?.querySelector(".member-finder-row-chosen") ??
                finder?.querySelector(".member-finder-row");
            input?.scrollIntoView?.({block: "nearest"});
            row?.scrollIntoView?.({block: "nearest"});
        },
    );

    const status = (): string => {
        const item = enter_item();
        if (item !== undefined) {
            return $t({defaultMessage: "Press Enter to add {name}."}, {name: item_name(item)});
        }
        const latest = shown_additions().filter(({key}) => latest_keys().has(key));
        return latest.length === 0
            ? ""
            : $t(
                  {defaultMessage: "Added: {names}."},
                  {names: intl.formatList(latest.map((addition) => item_name(addition.item)))},
              );
    };

    const member_row = (member: () => Member): JSX.Element => {
        const name_id = createUniqueId();
        return (
            <FinderRow
                entry={member()}
                name_id={name_id}
                is_manager={member().type === "user" && props.manager_ids.has(member().id)}
                is_removed={is_removed(member())}
            >
                <MemberRowButton
                    name_id={name_id}
                    is_removed={is_removed(member())}
                    remove_label={props.remove_label}
                    can_remove={props.can_remove(member())}
                    is_removing={props.is_removing(member())}
                    on_remove={() => {
                        remove(member());
                    }}
                    can_restore={props.can_restore(member())}
                    is_restoring={undoing().has(member_key(member()))}
                    on_restore={() => {
                        void restore(member());
                    }}
                />
            </FinderRow>
        );
    };

    const added_list = (): JSX.Element => (
        <Show when={listed_additions().length > 0}>
            <h3 class="member-finder-heading">{$t({defaultMessage: "Added just now"})}</h3>
            <ul class="member-finder-list" aria-label={$t({defaultMessage: "Added just now"})}>
                <For each={listed_additions()} keyed={(addition) => addition.key}>
                    {(addition) => {
                        const name_id = createUniqueId();
                        return (
                            <FinderRow
                                entry={finder_entry(addition().item)}
                                name_id={name_id}
                                details={addition().lines.length > 0 ? addition().lines : undefined}
                                is_manager={
                                    addition().item.type === "user" &&
                                    props.manager_ids.has(addition().user_ids[0] ?? 0)
                                }
                            >
                                <Show
                                    when={
                                        props.can_undo_add(addition()) &&
                                        addition().user_ids.length + addition().group_ids.length > 0
                                    }
                                >
                                    <RowButton
                                        variant="quiet"
                                        subject_id={name_id}
                                        busy={undoing().has(addition().key)}
                                        on_click={() => {
                                            void undo_addition(addition());
                                        }}
                                    >
                                        {$t({defaultMessage: "Undo"})}
                                    </RowButton>
                                </Show>
                            </FinderRow>
                        );
                    }}
                </For>
            </ul>
        </Show>
    );

    return (
        <div
            ref={(element) => {
                finder = element;
            }}
            class="member-finder"
        >
            {/* The keys come from the field in it. */}
            <div onKeyDown={on_field_key}>
                <SettingsFilterInput
                    class="member-finder-field"
                    value={text()}
                    placeholder={
                        props.can_add
                            ? $t({defaultMessage: "Find or add somebody"})
                            : $t({defaultMessage: "Find somebody"})
                    }
                    on_input={change_text}
                    on_paste_lines={(pasted) => {
                        change_text(
                            pasted
                                .split("\n")
                                .map((line) => line.trim())
                                .filter((line) => line !== "")
                                .join(", "),
                        );
                    }}
                    on_enter={() => {
                        const item = enter_item();
                        const found = named();
                        void (found === undefined
                            ? add(item === undefined ? [] : [item])
                            : add(found.items, {is_named_list: true}));
                    }}
                    input_ref={(element) => {
                        input = element;
                    }}
                />
            </div>
            <span class="visually-hidden" role="status">
                {status()}
            </span>
            {props.children}
            <Show when={error()}>
                {(message) => (
                    <p class="member-finder-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show when={notice()}>
                {(message) => (
                    <p class="member-finder-note" role="status">
                        {message()}
                    </p>
                )}
            </Show>
            <MatchedQuery value={name_query}>
                {/* First, in view of the field, for a look and for "Undo". */}
                {added_list()}
                <Show when={candidates().length > 0}>
                    <h3 class="member-finder-heading">{props.not_in_text}</h3>
                    <ul class="member-finder-list" aria-label={props.not_in_text}>
                        <For each={shown_candidates()} keyed={item_key}>
                            {(item) => {
                                const name_id = createUniqueId();
                                return (
                                    <FinderRow
                                        entry={finder_entry(item())}
                                        name_id={name_id}
                                        is_chosen={
                                            enter_item() !== undefined &&
                                            item_key(enter_item()!) === item_key(item())
                                        }
                                    >
                                        <Show
                                            when={
                                                props.takes_groups === true && has_members(item())
                                            }
                                        >
                                            <RowButton
                                                variant="quiet"
                                                subject_id={name_id}
                                                disabled={adding()}
                                                on_click={() => {
                                                    void add([item()], {in_place_of_group: true});
                                                }}
                                            >
                                                {$t({defaultMessage: "Add its members"})}
                                            </RowButton>
                                        </Show>
                                        <RowButton
                                            variant="secondary"
                                            subject_id={name_id}
                                            disabled={adding()}
                                            on_click={() => {
                                                void add([item()]);
                                            }}
                                        >
                                            {$t({defaultMessage: "Add"})}
                                        </RowButton>
                                    </FinderRow>
                                );
                            }}
                        </For>
                    </ul>
                    <Show when={candidates().length > shown_candidates().length}>
                        <RowButton
                            variant="quiet"
                            class="member-finder-more"
                            on_click={() => {
                                set_shows_all_candidates(true);
                                input?.focus();
                            }}
                        >
                            {is_translated("Show {count} more")
                                ? $t(
                                      {defaultMessage: "Show {count} more"},
                                      {count: candidates().length - shown_candidates().length},
                                  )
                                : $t({defaultMessage: "Show more"})}
                        </RowButton>
                    </Show>
                    <Show when={named()}>
                        {(found) => (
                            <>
                                <Show when={found().rest !== ""}>
                                    <p class="member-finder-note">
                                        {$t(
                                            {defaultMessage: "Already in, or unknown: {names}"},
                                            {names: found().rest},
                                        )}
                                    </p>
                                </Show>
                                <RowButton
                                    variant="secondary"
                                    class="member-finder-more"
                                    disabled={adding()}
                                    on_click={() => {
                                        void add(found().items, {is_named_list: true});
                                    }}
                                >
                                    {$t(
                                        {defaultMessage: "Add all {count, number}"},
                                        {count: found().items.length},
                                    )}
                                </RowButton>
                            </>
                        )}
                    </Show>
                </Show>
                <Show when={named() === undefined}>
                    <Show when={rows().length > 0}>
                        <h3 class="member-finder-heading">
                            {props.in_text}
                            <Show when={query() === ""}>
                                <span>{intl.formatNumber(rows_in().length)}</span>
                                <Show when={managers_count()}>
                                    {(count) => (
                                        <span class="member-finder-managers">
                                            {$t(
                                                {
                                                    defaultMessage:
                                                        "{count, plural, one {# can manage} other {# can manage}}",
                                                },
                                                {count: count()},
                                            )}
                                        </span>
                                    )}
                                </Show>
                            </Show>
                        </h3>
                    </Show>
                    <Show
                        when={rows().length > 0}
                        fallback={
                            <Show
                                when={query() !== ""}
                                fallback={
                                    <Show when={shown_additions().length === 0}>
                                        <p class="member-finder-note">{props.empty_text}</p>
                                    </Show>
                                }
                            >
                                <Show
                                    when={
                                        listed_additions().length === 0 && !query().startsWith("#")
                                    }
                                >
                                    <p class="member-finder-note">
                                        {found_by_name() === undefined
                                            ? props.nobody_called_text(query())
                                            : $t(
                                                  {
                                                      defaultMessage:
                                                          "Already in, or unknown: {names}",
                                                  },
                                                  {names: query()},
                                              )}
                                    </p>
                                </Show>
                            </Show>
                        }
                    >
                        <ul class="member-finder-list" aria-label={props.label}>
                            <LazyRows as="li" each={rows()} row_key={member_key}>
                                {(member) => member_row(member)}
                            </LazyRows>
                        </ul>
                    </Show>
                </Show>
            </MatchedQuery>
        </div>
    );
}
