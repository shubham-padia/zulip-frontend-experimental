// Organization settings: Custom emoji, as zulip/zulip's
// settings_emoji.ts and emoji_settings_admin.hbs (Apache-2.0). Users
// the organization lets add emoji upload an image with a name; an
// emoji's author and administrators may deactivate it.

import "./org_lists.css";
import "./emoji_settings.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Match, Show, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {group_setting_value_schema} from "../../api/register.ts";
import {load_server_emoji_data} from "../../emoji/use_emoji_data.ts";
import {$t} from "../../i18n.ts";
import {CircleAlertIcon, ImageIcon, TrashIcon, UploadIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {AppState, RealmEmoji} from "../../state/types.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {user_avatar_url} from "../../typeahead/person_typeahead_item.tsx";
import {ROLE_GUEST} from "../../user_roles.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import {
    custom_emoji_display_name,
    custom_emoji_image_types,
    deactivate_custom_emoji,
    max_custom_emoji_file_size_mib,
    upload_custom_emoji,
} from "../api/custom_emoji.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro, TaggedText, tag_marker} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

import {compare_text, create_table_sort} from "./table_sort.ts";

// As the web app's settings_data.user_can_add_custom_emoji: guests
// never may, whatever the setting says.
export function can_add_custom_emoji(state: AppState): boolean {
    const user = state.users[state.current_user_id];
    if (user === undefined || user.role === ROLE_GUEST) {
        return false;
    }
    const setting = read_setting(
        state.settings_data,
        "realm_can_add_custom_emoji_group",
        group_setting_value_schema,
    );
    return setting !== undefined && is_user_in_setting_group(setting, user.user_id, state);
}

// As the web app's can_delete_emoji.
export function can_deactivate_custom_emoji(state: AppState, emoji: RealmEmoji): boolean {
    return is_organization_admin(state) || emoji.author_id === state.current_user_id;
}

// The names of the default emoji, which a custom emoji of the same
// name overrides. Undefined until the server's emoji data arrives.
function use_default_emoji_names(state: AppState): Accessor<Set<string> | undefined> {
    const [names, set_names] = createSignal<Set<string> | undefined>(undefined);
    createEffect(
        () => state.realm.server_emoji_data_url,
        (url) => {
            let current = true;
            void (async () => {
                try {
                    const data = await load_server_emoji_data(url);
                    if (current) {
                        set_names(new Set(Object.values(data.code_to_names).flat()));
                    }
                } catch {
                    // Without the data, no override warnings show.
                }
            })();
            return () => {
                current = false;
            };
        },
    );
    return names;
}

// Spaces become underscores, as the server stores names.
function stored_emoji_name(name: string): string {
    return name.trim().replaceAll(" ", "_");
}

type SortKey = "name" | "author";

type DialogState =
    | {kind: "add"}
    | {kind: "override"; name: string; file: File}
    | {kind: "deactivate"; emoji: RealmEmoji};

function AddEmojiDialog(props: {
    is_default_emoji: (name: string) => boolean;
    on_override: (name: string, file: File) => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [name, set_name] = createSignal("");
    const [file, set_file] = createSignal<File | undefined>(undefined);
    const [file_error, set_file_error] = createSignal<string | undefined>(undefined);
    const preview_url = createMemo<string | undefined>((previous) => {
        if (previous !== undefined) {
            URL.revokeObjectURL(previous);
        }
        const chosen = file();
        return chosen === undefined ? undefined : URL.createObjectURL(chosen);
    });
    let file_input: HTMLInputElement | undefined;
    let override: {name: string; file: File} | undefined;

    const choose_file = (chosen: File | undefined): void => {
        set_file_error(undefined);
        if (chosen === undefined) {
            return;
        }
        if (!custom_emoji_image_types.includes(chosen.type)) {
            set_file_error($t({defaultMessage: "File type is not supported."}));
            return;
        }
        if (chosen.size > max_custom_emoji_file_size_mib * 1024 * 1024) {
            set_file_error(
                $t(
                    {defaultMessage: "File size must be at most {max_file_size} MiB."},
                    {max_file_size: max_custom_emoji_file_size_mib},
                ),
            );
            return;
        }
        set_file(chosen);
    };

    const submit = async (): Promise<void> => {
        const chosen = file();
        const emoji_name = name();
        if (emoji_name.trim() === "") {
            throw new UserError($t({defaultMessage: "Failed: Emoji name is required."}));
        }
        const stored = stored_emoji_name(emoji_name);
        if (
            Object.values(state.realm_emoji).some(
                (emoji) => emoji.name === stored && !emoji.deactivated,
            )
        ) {
            throw new UserError(
                $t({defaultMessage: "Failed: A custom emoji with this name already exists."}),
            );
        }
        if (chosen === undefined) {
            return;
        }
        if (props.is_default_emoji(stored)) {
            if (!is_organization_admin(state)) {
                throw new UserError(
                    $t({
                        defaultMessage:
                            "Failed: There is a default emoji with this name. Only administrators can override default emoji.",
                    }),
                );
            }
            override = {name: emoji_name, file: chosen};
            return;
        }
        await upload_custom_emoji(account, emoji_name, chosen);
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new emoji"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_disabled={name() === "" || file() === undefined}
            on_submit={submit}
            on_close={() => {
                if (override === undefined) {
                    props.on_close();
                } else {
                    props.on_override(override.name, override.file);
                }
            }}
        >
            <div class="emoji-upload">
                <input
                    ref={(element) => {
                        file_input = element;
                    }}
                    type="file"
                    class="emoji-upload-file-input"
                    accept={custom_emoji_image_types.join(",")}
                    aria-label={$t({defaultMessage: "Upload image or GIF"})}
                    onChange={(event) => {
                        choose_file(event.currentTarget.files?.[0]);
                        event.currentTarget.value = "";
                    }}
                />
                <div class="emoji-upload-preview" aria-hidden="true">
                    <Show
                        when={preview_url()}
                        fallback={<ImageIcon class="emoji-upload-placeholder" />}
                    >
                        {(url) => <img class="emoji-upload-preview-image" src={url()} alt="" />}
                    </Show>
                </div>
                <div class="emoji-upload-controls">
                    <div class="emoji-upload-buttons">
                        <SettingsButton
                            variant="quiet"
                            icon={<UploadIcon class="org-list-button-icon" />}
                            on_click={() => {
                                file_input?.click();
                            }}
                        >
                            {$t({defaultMessage: "Upload image or GIF"})}
                        </SettingsButton>
                        <Show when={file()}>
                            <SettingsButton
                                variant="danger"
                                on_click={() => {
                                    set_file(undefined);
                                }}
                            >
                                {$t({defaultMessage: "Clear image"})}
                            </SettingsButton>
                        </Show>
                    </div>
                    <Show when={file()}>
                        {(chosen) => (
                            <span dir="auto" class="emoji-upload-file-name">
                                {chosen().name}
                            </span>
                        )}
                    </Show>
                    <Show when={file_error()}>
                        {(message) => (
                            <span class="emoji-upload-error" role="alert">
                                {message()}
                            </span>
                        )}
                    </Show>
                </div>
            </div>
            <label class="org-list-dialog-label" for="emoji-name-input">
                {$t({defaultMessage: "Emoji name"})}
            </label>
            <SettingsTextInput
                id="emoji-name-input"
                class="org-list-dialog-input"
                value={name()}
                placeholder={$t({defaultMessage: "leafy green vegetable"})}
                on_input={set_name}
            />
        </SettingsDialog>
    );
}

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
            {(user) => (
                <span class="org-list-user">
                    <img class="org-list-user-avatar" src={user_avatar_url(user())} alt="" />
                    <span dir="auto" class="org-list-user-name">
                        {user().full_name}
                    </span>
                </span>
            )}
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

    const rows = createMemo(() => {
        const query = filter().trim().toLowerCase();
        const key = sort.key();
        const direction = sort.direction() === "ascending" ? 1 : -1;
        return Object.values(state.realm_emoji)
            .filter((emoji) => !emoji.deactivated && emoji.name.toLowerCase().includes(query))
            .toSorted((a, b) => {
                if (key === "name") {
                    return direction * compare_text(a.name, b.name);
                }
                // Emoji without a known author go last, either way.
                const author_a = author_name(a);
                const author_b = author_name(b);
                if (author_a === author_b) {
                    return 0;
                }
                if (author_a === undefined || author_b === undefined) {
                    return author_a === undefined ? 1 : -1;
                }
                // The user's own emoji go first.
                const a_is_mine = a.author_id === state.current_user_id;
                const b_is_mine = b.author_id === state.current_user_id;
                if (a_is_mine !== b_is_mine) {
                    return a_is_mine ? -direction : direction;
                }
                return direction * compare_text(author_a, author_b);
            });
    });

    const has_active_emoji = (): boolean =>
        Object.values(state.realm_emoji).some((emoji) => !emoji.deactivated);

    return (
        <div class="emoji-settings">
            <Show
                when={can_add_custom_emoji(state)}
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
                <SettingsButton
                    variant="quiet"
                    class="settings-list-add-button"
                    on_click={() => {
                        set_dialog({kind: "add"});
                    }}
                >
                    {$t({defaultMessage: "Add a new emoji"})}
                </SettingsButton>
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Custom emoji"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    placeholder={$t({defaultMessage: "Filter"})}
                />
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
                            <td class="settings-table-cell">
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
                            <td class="settings-table-cell">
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
