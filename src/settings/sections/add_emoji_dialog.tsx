// The dialog that adds custom emoji, as zulip/zulip's
// web/templates/settings/add_emoji.hbs (Apache-2.0), but for several
// images at once. Each emoji is named after its file, so that only
// names with a problem need the user.

import "./add_emoji_dialog.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createMemo,
    createSignal,
    flush,
    onCleanup,
    untrack,
} from "solid-js";

import {Spinner} from "../../controls/spinner.tsx";
import {$t} from "../../i18n.ts";
import {CheckIcon, CircleAlertIcon, CloseIcon, ImageIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {send_when_allowed} from "../../state/retry.ts";
import type {RealmEmoji} from "../../state/types.ts";
import {upload_custom_emoji} from "../api/custom_emoji.ts";
import {create_file_url} from "../controls/file_url.ts";
import {DEFAULT_MAX_IMAGE_SIZE_MIB, image_file_error} from "../controls/image_file.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {error_message} from "../save_status.tsx";

import type {EmojiNameStatus} from "./emoji_names.ts";
import {
    emoji_name_of_file,
    emoji_name_statuses,
    is_usable,
    stored_emoji_name,
} from "./emoji_names.ts";

type NewEmoji = {
    id: number;
    file: File;
    // Why the image can't be uploaded, if so.
    file_error: string | undefined;
    // As the user types it.
    name: string;
    // Why the server refused it, with this name.
    upload_error: string | undefined;
};

function FilePreview(props: {file: File}): JSX.Element {
    const url = create_file_url(() => props.file);
    const [is_broken, set_is_broken] = createSignal(false);
    return (
        <Show
            when={!is_broken()}
            fallback={<ImageIcon class="new-emoji-image new-emoji-placeholder" />}
        >
            <img
                class="new-emoji-image"
                src={url()}
                alt=""
                onError={() => {
                    // Such as HEIC in most browsers, which the server
                    // can still take.
                    set_is_broken(true);
                }}
            />
        </Show>
    );
}

function taken_text(emoji: RealmEmoji, state: ReturnType<typeof use_app>["state"]): string {
    if (emoji.author_id === state.current_user_id) {
        return $t({defaultMessage: "Taken: you added it. Give this one another name."});
    }
    const author = emoji.author_id === null ? undefined : state.users[emoji.author_id];
    return author === undefined
        ? $t({defaultMessage: "A custom emoji with this name already exists."})
        : $t(
              {defaultMessage: "Taken: {name} added it. Give this one another name."},
              {name: author.full_name},
          );
}

function name_problem(
    status: EmojiNameStatus,
    state: ReturnType<typeof use_app>["state"],
): string | undefined {
    switch (status.kind) {
        case "default_emoji":
            return $t({defaultMessage: "Only administrators can override default emoji."});
        case "missing":
            return $t({defaultMessage: "Give it a name."});
        case "invalid_characters":
            return $t({
                defaultMessage:
                    "Emoji names must contain only lowercase English letters, digits, spaces, dashes, and underscores.",
            });
        case "invalid_end":
            return $t({
                defaultMessage: "Emoji names must end with either a letter or digit.",
            });
        case "taken":
            return taken_text(status.by, state);
        case "repeated":
            return $t({defaultMessage: "Another one here has this name."});
        default:
            return undefined;
    }
}

function NewEmojiRow(props: {
    emoji: NewEmoji;
    status: EmojiNameStatus;
    is_uploading: boolean;
    // While any emoji is being uploaded.
    is_locked: boolean;
    on_name: (name: string) => void;
    on_remove: () => void;
}): JSX.Element {
    const {state} = use_app();
    const problem = (): string | undefined =>
        props.is_uploading
            ? undefined
            : (props.emoji.file_error ??
              props.emoji.upload_error ??
              name_problem(props.status, state));
    return (
        <li class={["new-emoji", {"new-emoji-problem": problem() !== undefined}]}>
            <FilePreview file={props.emoji.file} />
            <Show
                when={props.emoji.file_error === undefined}
                fallback={
                    <span dir="auto" class="new-emoji-file-name">
                        {props.emoji.file.name}
                    </span>
                }
            >
                <label class="new-emoji-name">
                    <span aria-hidden="true" class="new-emoji-colon">
                        :
                    </span>
                    <input
                        type="text"
                        dir="ltr"
                        class="new-emoji-name-input"
                        // For browsers without field-sizing.
                        size={Math.max(1, props.emoji.name.length)}
                        value={props.emoji.name}
                        aria-label={$t(
                            {defaultMessage: "Emoji name for {file_name}"},
                            {file_name: props.emoji.file.name},
                        )}
                        aria-invalid={problem() === undefined ? undefined : "true"}
                        autocomplete="off"
                        autocapitalize="none"
                        spellcheck="false"
                        readonly={props.is_locked}
                        onInput={(event) => {
                            props.on_name(event.currentTarget.value);
                        }}
                    />
                    <span aria-hidden="true" class="new-emoji-colon">
                        :
                    </span>
                </label>
            </Show>
            <div
                class={["new-emoji-status", {"new-emoji-uploading": props.is_uploading}]}
                role="status"
            >
                <Switch
                    fallback={
                        <>
                            <CheckIcon class="new-emoji-status-icon" />
                            <span>
                                {props.status.kind === "overrides_default"
                                    ? $t({
                                          defaultMessage:
                                              "Zulip has one with this name too. Yours takes its place.",
                                      })
                                    : $t({defaultMessage: "Free"})}
                            </span>
                        </>
                    }
                >
                    <Match when={props.is_uploading}>
                        <Spinner class="new-emoji-status-icon" />
                        <span>{$t({defaultMessage: "Uploading…"})}</span>
                    </Match>
                    <Match when={problem()}>
                        {(text) => (
                            <>
                                <CircleAlertIcon class="new-emoji-status-icon" />
                                <span>{text()}</span>
                            </>
                        )}
                    </Match>
                </Switch>
            </div>
            <SettingsIconButton
                class="new-emoji-remove"
                label={$t({defaultMessage: "Leave out"})}
                icon={CloseIcon}
                disabled={props.is_locked}
                on_click={props.on_remove}
            />
        </li>
    );
}

export function AddEmojiDialog(props: {
    // To start with; more can be dropped on the dialog.
    files: readonly File[];
    is_default_emoji: (name: string) => boolean;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    let list: HTMLUListElement | undefined;
    let next_id = 0;
    const new_emoji_of_files = (files: readonly File[]): NewEmoji[] =>
        files.map((file) => {
            next_id += 1;
            return {
                id: next_id,
                file,
                file_error: image_file_error(file, DEFAULT_MAX_IMAGE_SIZE_MIB),
                name: emoji_name_of_file(file.name),
                upload_error: undefined,
            };
        });
    const [new_emoji, set_new_emoji] = createSignal(untrack(() => new_emoji_of_files(props.files)));
    const [uploading_id, set_uploading_id] = createSignal<number | undefined>(undefined);
    const uploads = new AbortController();
    onCleanup(() => {
        uploads.abort();
    });

    const statuses = createMemo(
        () =>
            new Map(
                emoji_name_statuses(
                    // An image that can't be used takes no name.
                    new_emoji().map((emoji) => (emoji.file_error === undefined ? emoji.name : "")),
                    {
                        custom_emoji: Object.values(state.realm_emoji),
                        is_default_emoji: props.is_default_emoji,
                        can_override: is_organization_admin(state),
                    },
                ).map((status, index) => [new_emoji()[index]!.id, status]),
            ),
    );
    const status_of = (emoji: NewEmoji): EmojiNameStatus =>
        statuses().get(emoji.id) ?? {kind: "missing"};
    const usable = createMemo(() =>
        new_emoji().filter(
            (emoji) =>
                emoji.file_error === undefined &&
                (is_usable(status_of(emoji)) || emoji.id === uploading_id()),
        ),
    );
    const left_out = (): number => new_emoji().length - usable().length;

    const change = (id: number, changes: Partial<NewEmoji>): void => {
        set_new_emoji((current) =>
            current.map((emoji) => (emoji.id === id ? {...emoji, ...changes} : emoji)),
        );
    };
    const remove = (id: number): void => {
        set_new_emoji((current) => current.filter((emoji) => emoji.id !== id));
    };

    // One after another, as each is a request of its own.
    const submit = async (): Promise<void> => {
        let has_failed = false;
        for (const {id, name, file} of usable()) {
            set_uploading_id(id);
            try {
                await send_when_allowed(
                    async () => upload_custom_emoji(account, stored_emoji_name(name), file),
                    uploads.signal,
                );
                remove(id);
            } catch (error) {
                has_failed = true;
                change(id, {upload_error: error_message(error)});
            }
            if (uploads.signal.aborted) {
                return;
            }
        }
        set_uploading_id(undefined);
        if (!has_failed) {
            props.on_close();
        }
    };

    const submit_label = (): string => {
        const count = usable().length;
        return left_out() === 0
            ? $t({defaultMessage: "Add {count, number}"}, {count})
            : $t(
                  {defaultMessage: "Add {count, number}, leave out {left_out, number}"},
                  {count, left_out: left_out()},
              );
    };

    return (
        <SettingsDialog
            class="add-emoji-dialog"
            title={$t(
                {defaultMessage: "{count, plural, one {# new emoji} other {# new emoji}}"},
                {
                    count: new_emoji().filter((emoji) => emoji.file_error === undefined).length,
                },
            )}
            submit_label={submit_label()}
            submit_disabled={usable().length === 0}
            keep_open_on_submit
            on_submit={submit}
            on_close={props.on_close}
            on_drop_files={(files) => {
                if (uploading_id() === undefined) {
                    const added = new_emoji_of_files(files);
                    set_new_emoji((current) => [...current, ...added]);
                }
            }}
            on_open={(dialog) => {
                const first_field =
                    dialog.querySelector<HTMLInputElement>(
                        ":scope .new-emoji-problem .new-emoji-name-input",
                    ) ?? dialog.querySelector<HTMLInputElement>(":scope .new-emoji-name-input");
                first_field?.select();
                first_field?.focus();
            }}
            footer_extra={
                <span class="add-emoji-note">
                    {$t({defaultMessage: "Names come from the files"})}
                </span>
            }
        >
            <ul
                ref={(element) => {
                    list = element;
                }}
                class="new-emoji-list"
            >
                <For each={new_emoji()} keyed={(emoji) => emoji.id}>
                    {(emoji) => (
                        <NewEmojiRow
                            emoji={emoji()}
                            status={status_of(emoji())}
                            is_uploading={uploading_id() === emoji().id}
                            is_locked={uploading_id() !== undefined}
                            on_name={(name) => {
                                change(emoji().id, {name, upload_error: undefined});
                            }}
                            on_remove={() => {
                                if (new_emoji().length === 1) {
                                    props.on_close();
                                } else {
                                    remove(emoji().id);
                                    flush();
                                    // Its button is gone.
                                    list?.querySelector<HTMLInputElement>(
                                        ":scope .new-emoji-name-input",
                                    )?.focus();
                                }
                            }}
                        />
                    )}
                </For>
            </ul>
        </SettingsDialog>
    );
}
