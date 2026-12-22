// The dialog that gives a channel's email address, as zulip/zulip's
// web/src/stream_edit.ts show_stream_email_address_modal and
// web/templates/stream_settings/copy_email_address_modal.hbs
// (Apache-2.0): who sends the messages, which parts of the emails
// they include, and the address to copy.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onCleanup, onSettled} from "solid-js";

import {get_channel_email_address} from "../api/channels.ts";
import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon} from "../icons.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {
    SettingsBanner,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    error_message,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

// The parts of the emails that the address asks the server to keep,
// in the order the web app lists them.
const email_flags = ["show-sender", "include-footer", "include-quotes", "prefer-html"] as const;
type EmailFlag = (typeof email_flags)[number];

function flag_label(flag: EmailFlag): string {
    const labels: Record<EmailFlag, () => string> = {
        "show-sender": () => $t({defaultMessage: "The sender's email address"}),
        "include-footer": () => $t({defaultMessage: "Email footers (e.g., signature)"}),
        "include-quotes": () => $t({defaultMessage: "Quoted original email (in replies)"}),
        "prefer-html": () => $t({defaultMessage: "Use html encoding (not recommended)"}),
    };
    return labels[flag]();
}

// As stream_edit.get_stream_email_address: the address with the
// flags, in the given order, before the "@".
export function channel_email_address_with_flags(
    address: string,
    flags: readonly string[],
): string {
    let clean_address = address;
    for (const flag of email_flags) {
        clean_address = clean_address.replace(`.${flag}`, "");
    }
    const flag_string = flags.map((flag) => `.${flag}`).join("");
    return clean_address.replace("@", () => `${flag_string}@`);
}

// As stream_data.get_current_user_and_their_bots_with_post_messages_permission:
// the current user and their active bots who may post in the
// channel. Whether the current user may reach the channel stands in
// for their bots, as in the web app.
export function channel_email_senders(
    state: AppState,
    channel: ChannelInfo,
): {user_id: number; name: string}[] {
    if (!can_post_messages_in_channel(state, channel)) {
        return [];
    }
    const bots = Object.values(state.users)
        .filter(
            (user) =>
                user.is_bot &&
                user.is_active &&
                user.bot_owner_id === state.current_user_id &&
                is_user_in_setting_group(channel.can_send_message_group, user.user_id, state),
        )
        .toSorted((a, b) => a.full_name.localeCompare(b.full_name));
    return [
        {user_id: state.current_user_id, name: $t({defaultMessage: "You"})},
        ...bots.map((bot) => ({user_id: bot.user_id, name: bot.full_name})),
    ];
}

export function ChannelEmailDialog(props: {
    channel: ChannelInfo;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const sender_id = createUniqueId();
    // "" is the Email Gateway bot, the server's default sender.
    const [sender, set_sender] = createSignal("");
    // The address for the chosen sender; undefined until generated,
    // or after the sender changes.
    const [address, set_address] = createSignal<string | undefined>(undefined);
    const [flags, set_flags] = createSignal<readonly EmailFlag[]>(["show-sender"]);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const [copied, set_copied] = createSignal(false);
    let copied_timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(copied_timer);
    });

    const may_choose_sender = (): boolean => state.realm.zulip_feature_level >= 335;
    const sender_options = createMemo(() => [
        {value: "", label: $t({defaultMessage: "Email Gateway bot"})},
        ...channel_email_senders(state, props.channel).map((option) => ({
            value: String(option.user_id),
            label: option.name,
        })),
    ]);
    const shown_address = (): string | undefined => {
        const current = address();
        return current === undefined
            ? undefined
            : channel_email_address_with_flags(current, flags());
    };

    const generate = async (): Promise<void> => {
        const chosen = sender();
        set_address(
            await get_channel_email_address(
                account,
                props.channel.stream_id,
                chosen === "" ? undefined : Number(chosen),
            ),
        );
    };

    onSettled(() => {
        void (async () => {
            try {
                await generate();
            } catch (error) {
                set_failure(error_text(error));
            }
        })();
    });

    const copy = async (): Promise<void> => {
        const text = shown_address();
        if (text === undefined) {
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            set_copied(true);
            clearTimeout(copied_timer);
            copied_timer = setTimeout(() => {
                set_copied(false);
            }, 1500);
        } catch (error) {
            set_failure(error_message(error));
        }
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Generate channel email address"})}
            help_url="/help/message-a-channel-by-email#configuration-options"
            submit_label={$t({defaultMessage: "Generate email address"})}
            cancel_label={$t({defaultMessage: "Close"})}
            keep_open_on_submit
            on_submit={generate}
            on_close={props.on_close}
        >
            <div class="channel-email-dialog">
                <Show when={may_choose_sender()}>
                    <SettingsField
                        label={$t({
                            defaultMessage:
                                "Who should be the sender of the Zulip messages for this email address?",
                        })}
                        for_id={sender_id}
                    >
                        <SettingsSelect
                            id={sender_id}
                            value={sender()}
                            options={sender_options()}
                            on_change={(value) => {
                                set_sender(value);
                                set_address(undefined);
                            }}
                        />
                    </SettingsField>
                </Show>
                <p class="channel-email-question">
                    {$t({
                        defaultMessage:
                            "Which parts of the emails should be included in the Zulip messages?",
                    })}
                </p>
                <For each={email_flags}>
                    {(flag) => (
                        <SettingsCheckbox
                            label={flag_label(flag)}
                            checked={flags().includes(flag)}
                            on_change={(checked) => {
                                set_flags(
                                    email_flags.filter((item) =>
                                        item === flag ? checked : flags().includes(item),
                                    ),
                                );
                            }}
                        />
                    )}
                </For>
                <p class="channel-email-heading">
                    {$t({defaultMessage: "Channel email address:"})}
                </p>
                <div class="channel-email-address-row">
                    <Show
                        when={shown_address()}
                        fallback={
                            <span class="channel-email-placeholder">
                                {$t({
                                    defaultMessage:
                                        "Generate the email address for the chosen sender.",
                                })}
                            </span>
                        }
                    >
                        {(text) => (
                            <>
                                <code class="channel-email-address">{text()}</code>
                                <button
                                    type="button"
                                    class="settings-icon-button channel-email-copy-button"
                                    aria-label={
                                        copied()
                                            ? $t({defaultMessage: "Copied!"})
                                            : $t({defaultMessage: "Copy email address"})
                                    }
                                    data-tooltip={
                                        copied()
                                            ? $t({defaultMessage: "Copied!"})
                                            : $t({defaultMessage: "Copy email address"})
                                    }
                                    onClick={() => {
                                        void copy();
                                    }}
                                >
                                    <Show
                                        when={copied()}
                                        fallback={<CopyIcon class="channel-settings-button-icon" />}
                                    >
                                        <CheckIcon class="channel-settings-button-icon" />
                                    </Show>
                                </button>
                            </>
                        )}
                    </Show>
                </div>
                <Show when={failure()}>
                    {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
                </Show>
            </div>
        </SettingsDialog>
    );
}
