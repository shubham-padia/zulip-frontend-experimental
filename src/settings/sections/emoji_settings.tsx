// Organization settings: Custom emoji, as zulip/zulip's
// settings_emoji.ts and emoji_settings_admin.hbs (Apache-2.0). Users
// the organization lets add emoji upload an image with a name; an
// emoji's author and administrators may deactivate it.

import "./org_lists.css";
import "./emoji_settings.css";
import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {use_server_emoji_data} from "../../emoji/use_emoji_data.ts";
import {$t} from "../../i18n.ts";
import {CircleAlertIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {AppState, RealmEmoji} from "../../state/types.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {
    custom_emoji_display_name,
    deactivate_custom_emoji,
    upload_custom_emoji,
} from "../api/custom_emoji.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro, TaggedText, tag_marker} from "../controls/settings_list.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {SettingsBanner, SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {AddEmojiDialog, stored_emoji_name} from "./add_emoji_dialog.tsx";
import {can_deactivate_custom_emoji, user_can_add_custom_emoji} from "./emoji_permissions.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

// The names of the default emoji, which a custom emoji of the same
// name overrides. Undefined until the server's emoji data arrives.
function use_default_emoji_names(state: AppState): Accessor<Set<string> | undefined> {
    const server_data = use_server_emoji_data(state);
    return createMemo(() => {
        const data = server_data();
        return data === undefined ? undefined : new Set(Object.values(data.code_to_names).flat());
    });
}

type SortKey = "name" | "author";

type DialogState =
    | {kind: "add"}
    | {kind: "override"; name: string; file: File}
    | {kind: "deactivate"; emoji: RealmEmoji};

function EmojiAuthor(props: {author_id: number | null}): JSX.Element {
    const {state} = use_app();
    const author = (): AppState["users"][number] | undefined =>
        props.author_id === null ? undefined : state.users[props.author_id];
    return (
        <Show
            when={author()}
            fallback={
                <span class="settings-table-cell-muted">
                    {$t({defaultMessage: "Unknown author"})}
                </span>
            }
        >
            {(user) => <SettingsUserPill user_id={user().user_id} />}
        </Show>
    );
}

export function EmojiSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const sort = create_table_sort<SortKey>("name");
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    const default_names = use_default_emoji_names(state);
    const is_default_emoji = (name: string): boolean => default_names()?.has(name) === true;

    const author_name = (emoji: RealmEmoji): string | undefined =>
        emoji.author_id === null ? undefined : state.users[emoji.author_id]?.full_name;

    // The user's own emoji come first, and those without a known
    // author last.
    const compare_authors = (a: RealmEmoji, b: RealmEmoji): number => {
        const rank = (emoji: RealmEmoji): number => {
            if (emoji.author_id === state.current_user_id) {
                return 0;
            }
            return author_name(emoji) === undefined ? 2 : 1;
        };
        return (
            compare_numbers(rank(a), rank(b)) ||
            compare_text(author_name(a) ?? "", author_name(b) ?? "")
        );
    };
    const rows = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return sort.sort(
            Object.values(state.realm_emoji).filter(
                (emoji) => !emoji.deactivated && emoji.name.toLowerCase().includes(query),
            ),
            {
                name: (a, b) => compare_text(a.name, b.name),
                author: compare_authors,
            },
        );
    });

    const has_active_emoji = (): boolean =>
        Object.values(state.realm_emoji).some((emoji) => !emoji.deactivated);

    return (
        <div class="emoji-settings">
            <Show
                when={user_can_add_custom_emoji(state)}
                fallback={
                    <SettingsBanner variant="info">
                        {$t({defaultMessage: "You do not have permission to add custom emoji."})}
                    </SettingsBanner>
                }
            >
                <SettingsListIntro>
                    {$t(
                        {
                            defaultMessage:
                                "Add extra emoji for members of the {realm_name} organization.",
                        },
                        {realm_name: state.realm.realm_name},
                    )}
                </SettingsListIntro>
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Custom emoji"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter emoji"})}
                />
                <Show when={user_can_add_custom_emoji(state)}>
                    <SettingsAddButton
                        text={$t({defaultMessage: "Add a new emoji"})}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    />
                </Show>
            </SettingsListHeader>
            <SettingsTable
                label={$t({defaultMessage: "Custom emoji"})}
                columns={[
                    {label: $t({defaultMessage: "Name"}), sort: sort.column("name")},
                    {label: $t({defaultMessage: "Image"})},
                    {label: $t({defaultMessage: "Author"}), sort: sort.column("author")},
                    {
                        label: $t({defaultMessage: "Actions"}),
                        class: "settings-table-actions-column",
                    },
                ]}
                filter={filter()}
                has_rows={rows().length > 0}
                empty_message={
                    has_active_emoji()
                        ? $t({defaultMessage: "No custom emojis match your current filter."})
                        : $t({defaultMessage: "There are no custom emoji."})
                }
            >
                <LazyRows as="tr" each={rows()} row_key={(emoji) => emoji.name}>
                    {(emoji) => (
                        <tr class="settings-table-row" data-emoji-name={emoji().name}>
                            <td class="settings-table-cell">
                                <span class="emoji-settings-name">
                                    {custom_emoji_display_name(emoji().name)}
                                    <Show when={is_default_emoji(emoji().name)}>
                                        <span
                                            class="emoji-settings-override-warning"
                                            data-tooltip={$t({
                                                defaultMessage:
                                                    "This custom emoji overrides a default emoji with the same name.",
                                            })}
                                            aria-label={$t({
                                                defaultMessage:
                                                    "This custom emoji overrides a default emoji with the same name.",
                                            })}
                                            role="img"
                                        >
                                            <CircleAlertIcon class="emoji-settings-override-icon" />
                                        </span>
                                    </Show>
                                </span>
                            </td>
                            <td class="settings-table-cell settings-table-cell-control">
                                <a
                                    class="emoji-settings-image-link"
                                    href={emoji().source_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <img
                                        class="emoji-settings-image"
                                        src={emoji().source_url}
                                        alt={custom_emoji_display_name(emoji().name)}
                                    />
                                </a>
                            </td>
                            <td class="settings-table-cell">
                                <EmojiAuthor author_id={emoji().author_id} />
                            </td>
                            <td class="settings-table-cell settings-table-actions-cell">
                                <div class="settings-table-actions">
                                    <SettingsIconButton
                                        label={$t({defaultMessage: "Deactivate"})}
                                        icon={TrashIcon}
                                        intent="danger"
                                        disabled={!can_deactivate_custom_emoji(state, emoji())}
                                        on_click={() => {
                                            set_dialog({kind: "deactivate", emoji: emoji()});
                                        }}
                                    />
                                </div>
                            </td>
                        </tr>
                    )}
                </LazyRows>
            </SettingsTable>
            <Switch>
                <Match when={dialog()?.kind === "add"}>
                    <AddEmojiDialog
                        is_default_emoji={is_default_emoji}
                        on_override={(name, file) => {
                            set_dialog({kind: "override", name, file});
                        }}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "override" ? current : undefined;
                    })()}
                >
                    {(override) => (
                        <SettingsDialog
                            title={$t({defaultMessage: "Override default emoji?"})}
                            submit_label={$t({defaultMessage: "Confirm"})}
                            on_submit={async () => {
                                await upload_custom_emoji(
                                    account,
                                    override().name,
                                    override().file,
                                );
                            }}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        >
                            <p class="org-list-dialog-text">
                                <TaggedText
                                    text={$t(
                                        {
                                            defaultMessage:
                                                "There is a default emoji with this name. Do you want to override it with a custom emoji? The name <code>:{emoji_name}:</code> will no longer work to access the default emoji.",
                                        },
                                        {
                                            emoji_name: stored_emoji_name(override().name),
                                            code: tag_marker,
                                        },
                                    )}
                                    render={(chunk) => <code class="org-list-code">{chunk}</code>}
                                />
                            </p>
                        </SettingsDialog>
                    )}
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "deactivate" ? current.emoji : undefined;
                    })()}
                >
                    {(deactivated) => (
                        <SettingsDialog
                            title={$t({defaultMessage: "Deactivate custom emoji?"})}
                            submit_label={$t({defaultMessage: "Confirm"})}
                            submit_variant="danger"
                            on_submit={async () => {
                                await deactivate_custom_emoji(account, deactivated().name);
                            }}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        >
                            <p class="org-list-dialog-text">
                                {$t({
                                    defaultMessage:
                                        "A deactivated emoji will remain visible in existing messages and emoji reactions, but cannot be used on new messages.",
                                })}
                            </p>
                            <p class="org-list-dialog-text">
                                {$t({defaultMessage: "This action cannot be undone."})}
                            </p>
                        </SettingsDialog>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
