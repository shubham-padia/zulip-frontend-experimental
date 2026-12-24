// The invite dialog, as zulip/zulip's web/src/invite.ts and
// invite_user_modal.hbs (Apache-2.0): email invitations, or a
// reusable invitation link, with the role, channels and groups new
// users get, and when the invitation expires. It is a Frosted dialog,
// as the Channels overlay.

import "../controls/field.css";
import "../channels/channels_overlay.css";
import "./invite_dialog.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {invitation_failure} from "../api/invites.ts";
import type {Invitation} from "../api/invites.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {AddEmailBanner} from "../demo_organizations/add_email_banner.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {GroupMemberInput} from "../groups/group_member_input.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {SegmentedTabs} from "../layout/segmented_tabs.tsx";
import {on_leave_view} from "../routing/on_leave_view.ts";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {email_not_configured} from "../settings/sections/account_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import {ROLE_MEMBER} from "../user_roles.ts";

import {InviteSetupTips} from "./invite_advice.tsx";
import {InviteChannelsField, create_invite_channels} from "./invite_channels_field.tsx";
import {InviteCheckbox} from "./invite_checkbox.tsx";
import {InviteEmailPillInput} from "./invite_email_pill_input.tsx";
import {InviteExpiryField, invite_expiry_minutes} from "./invite_expiry_field.tsx";
import type {InviteExpiry} from "./invite_expiry_field.tsx";
import type {EmailPill} from "./invite_form.ts";
import {
    add_email_pills,
    can_create_multiuse_invite,
    can_invite_users_by_email,
    expiry_options,
    invite_group_options,
    parse_email,
    role_options,
} from "./invite_form.ts";
import {InviteResultBanner} from "./invite_result.tsx";
import type {InviteResult} from "./invite_result.tsx";
import {close_invite_dialog, invite_hash, is_invite_dialog_open} from "./invite_state.ts";
import {InviteWelcomeField, create_invite_welcome} from "./invite_welcome_field.tsx";

type InviteTab = "email" | "link";

function InviteForm(props: {on_close: () => void; title_id: string}): JSX.Element {
    const {state, actions} = use_app();
    // An owner of a demo organization without an email.
    const needs_email = (): boolean => email_not_configured(state);
    const can_email = (): boolean => can_invite_users_by_email(state);
    const can_link = (): boolean => can_create_multiuse_invite(state);
    const [tab, set_tab] = create_form_value<InviteTab>(() => (can_email() ? "email" : "link"));
    const [email_pills, set_email_pills] = createSignal<EmailPill[]>([]);
    const [email_text, set_email_text] = createSignal("");
    const [notify, set_notify] = createSignal(true);
    const [expiry, set_expiry] = createSignal<InviteExpiry>({
        choice: "14400",
        custom_value: "10",
        custom_unit: "days",
    });
    const [invite_as, set_invite_as] = createSignal(ROLE_MEMBER);
    const [group_ids, set_group_ids] = createSignal<number[]>([]);
    const channels = create_invite_channels(invite_as);
    const welcome = create_invite_welcome();
    const [pending, set_pending] = createSignal(false);
    const [result, set_result] = createSignal<InviteResult>();
    const ids = {
        emails: createUniqueId(),
        role: createUniqueId(),
        welcome: createUniqueId(),
        channels: createUniqueId(),
        groups: createUniqueId(),
    };
    const groups = createMemo(() => invite_group_options(state));
    const minutes = (): number | null | undefined => invite_expiry_minutes(expiry());
    // The emails to invite: the pills, and the text being typed if it
    // is an email, as the web app's get_current_email.
    const emails = (): string[] => {
        const list = email_pills().map((pill) => pill.email);
        const current = parse_email(email_text());
        if (
            current !== undefined &&
            email_pills().every((pill) => pill.address !== current.address)
        ) {
            list.push(current.email);
        }
        return list;
    };
    const can_submit = (): boolean =>
        !needs_email() &&
        !pending() &&
        minutes() !== undefined &&
        (tab() === "link" || emails().length > 0);

    let first_field: HTMLElement | undefined;
    onSettled(() => {
        first_field?.focus();
    });

    function invitation(): Invitation {
        const welcome_text = welcome.custom_text();
        return {
            invite_as: invite_as(),
            expires_in_minutes: minutes() ?? null,
            include_realm_default_subscriptions: channels.includes_default_channels(),
            stream_ids: channels.includes_default_channels() ? [] : channels.channel_ids(),
            group_ids: group_ids(),
            ...(welcome_text !== undefined && {welcome_message_custom_text: welcome_text}),
        };
    }

    async function submit(): Promise<void> {
        if (!can_submit()) {
            return;
        }
        set_pending(true);
        set_result(undefined);
        const current_tab = tab();
        const email_list = emails();
        try {
            if (current_tab === "email") {
                await actions.send_invites({
                    ...invitation(),
                    emails: email_list,
                    notify_referrer_on_join: notify(),
                });
                set_result({kind: "invited", count: email_list.length});
                // As in the web app, a custom time that the list has
                // becomes that choice.
                const standard = expiry_options().find(
                    (option) => option.value === String(minutes()),
                );
                if (standard !== undefined) {
                    set_expiry((previous) => ({...previous, choice: standard.value}));
                }
                set_email_pills([]);
                set_email_text("");
            } else {
                const link = await actions.create_invite_link(invitation());
                set_result({kind: "link", link});
            }
        } catch (error) {
            const failure = invitation_failure(error);
            if (failure === undefined) {
                set_result({kind: "error", message: error_text(error), failure});
            } else {
                set_result({
                    kind: "error",
                    message: failure.msg,
                    failure,
                });
                // As in the web app, the emails that failed stay to be
                // fixed, when the others were invited.
                if (failure.sent_invitations) {
                    set_email_pills(
                        add_email_pills([], failure.errors.map(([email]) => email).join("\n"))
                            .pills,
                    );
                    set_email_text("");
                }
            }
        } finally {
            set_pending(false);
        }
    }

    return (
        <form
            class="invite-form"
            novalidate
            onSubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <header class="channels-overlay-header">
                <h2 id={props.title_id} class="channels-overlay-title">
                    {$t({defaultMessage: "Invite users to organization"})}
                </h2>
                <IconButton
                    class="channels-overlay-close"
                    label={$t({defaultMessage: "Close"})}
                    icon={CloseIcon}
                    size="large"
                    onClick={() => {
                        props.on_close();
                    }}
                />
            </header>
            <Show when={needs_email()}>
                <div class="invite-email-needed">
                    <AddEmailBanner on_leave={props.on_close} />
                </div>
            </Show>
            <div class="invite-fields">
                <fieldset class="invite-fieldset" disabled={needs_email()}>
                    <SegmentedTabs
                        label={$t({defaultMessage: "How to invite"})}
                        value={tab()}
                        tabs={[
                            {
                                key: "email",
                                label: $t({defaultMessage: "Email invitation"}),
                                disabled: !can_email(),
                                disabled_reason: $t({
                                    defaultMessage:
                                        "You do not have permissions to send invite emails in this organization.",
                                }),
                            },
                            {
                                key: "link",
                                label: $t({defaultMessage: "Invitation link"}),
                                disabled: !can_link(),
                                disabled_reason: $t({
                                    defaultMessage:
                                        "You do not have permissions to create invite links in this organization.",
                                }),
                            },
                        ]}
                        selected_ref={(element) => {
                            first_field = element;
                        }}
                        on_change={(key) => {
                            set_tab(key);
                            set_result(undefined);
                        }}
                    />
                    <InviteSetupTips />
                    <Show when={result()}>
                        {(current) => <InviteResultBanner result={current()} />}
                    </Show>
                    <Show when={tab() === "email"}>
                        <div class="create-channel-field invite-email-field">
                            <label class="create-channel-label" for={ids.emails}>
                                {$t({
                                    defaultMessage: "Emails (one on each line or comma-separated)",
                                })}
                            </label>
                            <InviteEmailPillInput
                                id={ids.emails}
                                pills={email_pills()}
                                on_change={(pills) => {
                                    set_email_pills(pills);
                                }}
                                text={email_text()}
                                on_text_change={(text) => {
                                    set_email_text(text);
                                }}
                            />
                        </div>
                        <InviteCheckbox checked={notify()} on_change={set_notify}>
                            {$t({
                                defaultMessage:
                                    "Send me a direct message when my invitation is accepted",
                            })}
                        </InviteCheckbox>
                    </Show>
                    <InviteExpiryField expiry={expiry()} on_change={set_expiry} />
                    <div class="create-channel-field">
                        <label class="create-channel-label" for={ids.role}>
                            {$t({defaultMessage: "Users join as"})}
                        </label>
                        <select
                            id={ids.role}
                            class="field-input invite-role"
                            value={String(invite_as())}
                            onChange={(event) => {
                                const role = Number(event.currentTarget.value);
                                set_invite_as(role);
                                channels.reset_for_role(role);
                            }}
                        >
                            <For each={role_options(state)}>
                                {(option) => (
                                    <option value={String(option.code)}>{option.label}</option>
                                )}
                            </For>
                        </select>
                    </div>
                    <InviteChannelsField channels={channels} />
                    <Show when={groups().length > 0}>
                        <div class="create-channel-field invite-groups">
                            <label class="create-channel-label" for={ids.groups}>
                                {$t({defaultMessage: "User groups they should join"})}
                            </label>
                            <GroupMemberInput
                                id={ids.groups}
                                selection={{user_ids: [], group_ids: group_ids()}}
                                on_change={(selection) => {
                                    set_group_ids(selection.group_ids);
                                }}
                                groups={groups()}
                                allow_users={false}
                                placement="above"
                                placeholder={$t({defaultMessage: "Add user groups"})}
                                label={$t({defaultMessage: "User groups they should join"})}
                            />
                        </div>
                    </Show>
                    <Show when={is_organization_admin(state)}>
                        <InviteWelcomeField welcome={welcome} />
                    </Show>
                </fieldset>
            </div>
            <div class="create-channel-actions">
                <Button
                    variant="secondary"
                    class="invite-cancel"
                    onClick={() => {
                        props.on_close();
                    }}
                >
                    {$t({defaultMessage: "Close"})}
                </Button>
                <Button
                    type="submit"
                    variant="primary"
                    class="invite-submit"
                    disabled={!can_submit()}
                    aria-busy={pending() ? "true" : undefined}
                >
                    {tab() === "email"
                        ? pending()
                            ? $t({defaultMessage: "Inviting…"})
                            : $t({defaultMessage: "Invite"})
                        : pending()
                          ? $t({defaultMessage: "Creating link…"})
                          : $t({defaultMessage: "Create link"})}
                </Button>
            </div>
        </form>
    );
}

function InviteDialogPanel(props: {on_close: () => void}): JSX.Element {
    const title_id = createUniqueId();
    // Opened from the settings, it has no address of its own.
    on_leave_view(close_invite_dialog);
    return (
        <OverlayModal
            class="channels-overlay invite-dialog"
            labelled_by={title_id}
            on_close={props.on_close}
        >
            <InviteForm on_close={props.on_close} title_id={title_id} />
        </OverlayModal>
    );
}

// Shows the dialog when open_invite_dialog() asks for it, or at
// #invite, which closing leaves for the view behind it.
export function InviteDialog(): JSX.Element {
    const {state} = use_app();
    const overlay_hash = create_overlay_hash((hash) => hash === invite_hash);
    const opened_by_hash = (): boolean => overlay_hash.hash() !== undefined;
    const can_invite = (): boolean =>
        can_invite_users_by_email(state) || can_create_multiuse_invite(state);
    const close = (): void => {
        close_invite_dialog();
        overlay_hash.leave();
    };
    createEffect(
        () => (is_invite_dialog_open() || opened_by_hash()) && !can_invite(),
        (forbidden) => {
            if (forbidden) {
                close();
            }
        },
    );
    return (
        <Show when={(is_invite_dialog_open() || opened_by_hash()) && can_invite()}>
            <InviteDialogPanel on_close={close} />
        </Show>
    );
}
