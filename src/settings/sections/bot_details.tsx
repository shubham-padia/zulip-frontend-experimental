// What an opened row of the bots table shows: the bot's API key for
// its owner, and what the user may do with the bot, as the actions of
// zulip/zulip's settings_bot_list_row.hbs (Apache-2.0).

import "./bot_details.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createSignal} from "solid-js";

import {CopyField} from "../../controls/copy_field.tsx";
import {hotkey_priority, use_hotkeys} from "../../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../../i18n.ts";
import {
    ArrowRightIcon,
    DownloadIcon,
    EditLineIcon,
    EyeIcon,
    EyeOffIcon,
    LinkIcon,
    RetryIcon,
    UserIcon,
    UserPlusIcon,
} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {show_user_profile} from "../../user_profile/user_profile_request.ts";
import {error_message} from "../save_status.tsx";
import {SettingsButton} from "../settings_controls.tsx";

import type {BotApiKey} from "./bot_api_key.ts";
import {create_bot_api_key} from "./bot_api_key.ts";
import {download_zuliprc, fetch_api_key} from "./bot_config.ts";
import {
    can_download_zuliprc,
    can_generate_integration_url,
    can_manage_bot,
    is_bot_owner,
} from "./bots_data.ts";
import type {BotDialog} from "./bots_section_dialogs.tsx";

const HIDDEN_KEY = "•".repeat(16);

function ErrorText(props: {children: string | undefined}): JSX.Element {
    return (
        <Show when={props.children}>
            {(message) => (
                <p class="bot-details-text bot-details-error" role="alert">
                    {message()}
                </p>
            )}
        </Show>
    );
}

// The key, hidden until the user asks to see it.
function KeyField(props: {api_key: string | undefined}): JSX.Element {
    const [is_shown, set_is_shown] = createSignal(false);
    const label = (): string =>
        is_shown() ? $t({defaultMessage: "Hide API key"}) : $t({defaultMessage: "Show API key"});
    return (
        <CopyField text={props.api_key ?? ""} label={$t({defaultMessage: "Copy API key"})}>
            <button
                type="button"
                class="bot-key-toggle"
                disabled={props.api_key === undefined}
                aria-label={label()}
                data-tooltip={label()}
                onClick={() => {
                    set_is_shown((shown) => !shown);
                }}
            >
                <Show when={is_shown()} fallback={<EyeIcon class="bot-key-toggle-icon" />}>
                    <EyeOffIcon class="bot-key-toggle-icon" />
                </Show>
            </button>
            <Show
                when={is_shown()}
                fallback={
                    <span class="copy-field-text bot-key-hidden" aria-hidden="true">
                        {props.api_key === undefined ? "" : HIDDEN_KEY}
                    </span>
                }
            >
                <code class="copy-field-text">{props.api_key}</code>
            </Show>
        </CopyField>
    );
}

// Asks before the key is replaced, where the key was.
function NewKeyQuestion(props: {key: BotApiKey; on_close: () => void}): JSX.Element {
    return (
        <div class="bot-details-question">
            <p class="bot-details-title">{$t({defaultMessage: "Generate a new API key?"})}</p>
            <div class="bot-key-change" aria-hidden="true">
                <s class="bot-key-old">{$t({defaultMessage: "the old one"})}</s>
                <ArrowRightIcon class="bot-key-arrow" />
                <span class="bot-key-new">{$t({defaultMessage: "a new one"})}</span>
            </div>
            <p class="bot-details-text">
                {$t({
                    defaultMessage:
                        "This invalidates the current API key. Integrations using the old key will stop working.",
                })}
            </p>
            <div class="bot-details-buttons">
                <SettingsButton
                    variant="brand"
                    busy={props.key.regenerating()}
                    on_click={() => {
                        void (async () => {
                            await props.key.regenerate();
                            props.on_close();
                        })();
                    }}
                >
                    {$t({defaultMessage: "Generate new key"})}
                </SettingsButton>
                <SettingsButton
                    class="bot-new-key-cancel"
                    variant="neutral"
                    disabled={props.key.regenerating()}
                    on_click={() => {
                        props.on_close();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </SettingsButton>
            </div>
        </div>
    );
}

function OwnerKey(props: {
    bot: User;
    // The buttons beside the one for a new key.
    children: JSX.Element;
}): JSX.Element {
    const key = create_bot_api_key(() => props.bot.user_id);
    const cannot_fetch = (): boolean => key.api_key() === undefined && key.failure() !== undefined;
    const [asking, set_asking] = createSignal(false);
    let element: HTMLDivElement | undefined;
    // Asking puts the focus on Cancel, so that pressing Enter twice
    // does not generate a new key, and it goes back afterwards.
    createEffect(
        asking,
        (is_asking) => {
            element?.scrollIntoView({block: "nearest"});
            element
                ?.querySelector<HTMLButtonElement>(
                    is_asking ? ":scope .bot-new-key-cancel" : ":scope .bot-new-key",
                )
                ?.focus();
        },
        {defer: true},
    );
    // Esc closes the question before it closes the settings, wherever
    // in them the focus is.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay + 1,
        while_typing: true,
        overlay: () => element?.closest("[role=dialog]") ?? undefined,
        run() {
            if (!asking()) {
                return false;
            }
            // Once the new key is on its way, there is nothing to cancel.
            if (!key.regenerating()) {
                set_asking(false);
            }
            return true;
        },
    });
    return (
        <div
            ref={(new_element) => {
                element = new_element;
            }}
            class="bot-details"
        >
            <Show
                when={!asking()}
                fallback={
                    <NewKeyQuestion
                        key={key}
                        on_close={() => {
                            set_asking(false);
                        }}
                    />
                }
            >
                <div class="bot-key-label">{$t({defaultMessage: "API key"})}</div>
                <Show when={!cannot_fetch()}>
                    <KeyField api_key={key.api_key()} />
                </Show>
                <ErrorText>{key.failure()}</ErrorText>
                <div class="bot-details-buttons">
                    <Show
                        when={cannot_fetch()}
                        fallback={
                            <SettingsButton
                                class="bot-new-key"
                                variant="neutral"
                                disabled={key.api_key() === undefined}
                                icon={<RetryIcon class="settings-button-icon" />}
                                on_click={() => {
                                    set_asking(true);
                                }}
                            >
                                {$t({defaultMessage: "New key"})}
                            </SettingsButton>
                        }
                    >
                        <SettingsButton
                            variant="neutral"
                            busy={key.retrying()}
                            icon={<RetryIcon class="settings-button-icon" />}
                            on_click={() => {
                                void key.retry();
                            }}
                        >
                            {$t({defaultMessage: "Retry"})}
                        </SettingsButton>
                    </Show>
                    {props.children}
                </div>
            </Show>
        </div>
    );
}

export function BotDetails(props: {
    bot: User;
    open_dialog: (dialog: BotDialog) => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [failure, set_failure] = createSignal<string | undefined>(undefined);

    const run = async (request: () => Promise<void>): Promise<void> => {
        set_failure(undefined);
        try {
            await request();
        } catch (error) {
            set_failure(error_message(error));
        }
    };

    const edit_button = (): JSX.Element => (
        <SettingsButton
            variant="neutral"
            icon={<EditLineIcon class="settings-button-icon" />}
            on_click={() => {
                show_user_profile(props.bot.user_id, "manage");
            }}
        >
            {$t({defaultMessage: "Edit"})}
        </SettingsButton>
    );
    const profile_button = (): JSX.Element => (
        <SettingsButton
            variant="neutral"
            icon={<UserIcon class="settings-button-icon" />}
            on_click={() => {
                show_user_profile(props.bot.user_id);
            }}
        >
            {$t({defaultMessage: "View profile"})}
        </SettingsButton>
    );
    const buttons = (): JSX.Element => (
        <>
            <Show when={can_download_zuliprc(state, props.bot)}>
                <SettingsButton
                    variant="neutral"
                    icon={<DownloadIcon class="settings-button-icon" />}
                    on_click={() => {
                        void run(async () => download_zuliprc(state, account, props.bot));
                    }}
                >
                    {$t({defaultMessage: "Download zuliprc"})}
                </SettingsButton>
            </Show>
            <Show when={can_generate_integration_url(state, props.bot)}>
                <SettingsButton
                    class="bot-details-wide-button"
                    variant="neutral"
                    icon={<LinkIcon class="settings-button-icon" />}
                    on_click={() => {
                        void run(async () => {
                            const api_key = await fetch_api_key(state, account, props.bot.user_id);
                            props.open_dialog({kind: "integration_url", api_key});
                        });
                    }}
                >
                    {$t({defaultMessage: "Generate URL for integration"})}
                </SettingsButton>
            </Show>
            {edit_button()}
            <SettingsButton
                class="bot-details-last-button"
                variant="danger"
                on_click={() => {
                    props.open_dialog({kind: "deactivate", bot: props.bot});
                }}
            >
                {$t({defaultMessage: "Deactivate"})}
            </SettingsButton>
        </>
    );

    return (
        <Switch
            fallback={
                <div class="bot-details">
                    <Show when={props.bot.is_system_bot && can_manage_bot(state, props.bot)}>
                        <p class="bot-details-text">
                            {$t({defaultMessage: "This bot cannot be managed."})}
                        </p>
                    </Show>
                    <div class="bot-details-buttons">{profile_button()}</div>
                </div>
            }
        >
            <Match when={!props.bot.is_active}>
                <div class="bot-details bot-details-deactivated">
                    <div class="bot-details-question">
                        <p class="bot-details-title">{$t({defaultMessage: "Deactivated"})}</p>
                        <p class="bot-details-text">
                            {$t({
                                defaultMessage:
                                    "It can't read or send anything, and its key doesn't work. What it wrote stays.",
                            })}
                        </p>
                    </div>
                    <div class="bot-details-buttons">
                        <Show when={can_manage_bot(state, props.bot)} fallback={profile_button()}>
                            <SettingsButton
                                variant="neutral"
                                icon={<UserPlusIcon class="settings-button-icon" />}
                                on_click={() => {
                                    props.open_dialog({kind: "reactivate", bot: props.bot});
                                }}
                            >
                                {$t({defaultMessage: "Reactivate"})}
                            </SettingsButton>
                            {edit_button()}
                        </Show>
                    </div>
                </div>
            </Match>
            <Match when={is_bot_owner(state, props.bot)}>
                <OwnerKey bot={props.bot}>{buttons()}</OwnerKey>
                <ErrorText>{failure()}</ErrorText>
            </Match>
            <Match when={can_manage_bot(state, props.bot) && !props.bot.is_system_bot}>
                <div class="bot-details">
                    <div class="bot-details-buttons">{buttons()}</div>
                </div>
                <ErrorText>{failure()}</ErrorText>
            </Match>
        </Switch>
    );
}
