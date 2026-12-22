// The Profile tab of the user profile: the user's details and custom
// profile fields, as zulip/zulip's user_profile_modal.hbs and
// user_custom_profile_fields.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {ExternalAccountIcon} from "../external_accounts/external_account_icon.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon, LinkIcon} from "../icons.tsx";
import {
    profile_field_types,
    profile_field_values,
    user_local_time,
} from "../popovers/user_card_data.ts";
import type {ProfileFieldValue} from "../popovers/user_card_data.ts";
import {UserCardTrigger} from "../popovers/user_card_trigger.tsx";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {RenderedFieldValue} from "./rendered_field_value.tsx";
import {bot_type_text, date_joined_text, profile_role_text} from "./user_profile_data.ts";

// How long a copy button shows that it copied.
const COPIED_MS = 1500;

// Copies a value, or with is_link, a link, as the web app's icons
// for them.
export function CopyButton(props: {text: string; label: string; is_link?: boolean}): JSX.Element {
    const [copied, set_copied] = createSignal(false);
    return (
        <button
            type="button"
            class="user-profile-copy"
            aria-label={props.label}
            data-tooltip={copied() ? $t({defaultMessage: "Copied!"}) : props.label}
            onClick={() => {
                void (async () => {
                    try {
                        await navigator.clipboard.writeText(props.text);
                        set_copied(true);
                        setTimeout(() => {
                            set_copied(false);
                        }, COPIED_MS);
                    } catch {
                        // The browser refused; nothing was copied.
                    }
                })();
            }}
        >
            <Show
                when={copied()}
                fallback={
                    props.is_link === true ? (
                        <LinkIcon class="user-profile-copy-icon" />
                    ) : (
                        <CopyIcon class="user-profile-copy-icon" />
                    )
                }
            >
                <CheckIcon class="user-profile-copy-icon" />
            </Show>
        </button>
    );
}

// Users, as chips that open their cards.
function UserChips(props: {user_ids: number[]}): JSX.Element {
    const {state} = use_app();
    return (
        <span class="user-profile-user-chips">
            <For each={props.user_ids}>
                {(user_id) => (
                    <UserCardTrigger class="user-profile-user-chip" user_id={user_id}>
                        <img
                            class="user-profile-user-chip-avatar"
                            src={state.users[user_id]?.avatar_url ?? `/avatar/${user_id}`}
                            alt=""
                        />
                        <span dir="auto" class="user-profile-user-chip-name">
                            {state.users[user_id]?.full_name ??
                                $t({defaultMessage: "Unknown user"})}
                        </span>
                    </UserCardTrigger>
                )}
            </For>
        </span>
    );
}

function FieldValue(props: {field: ProfileFieldValue}): JSX.Element {
    const field = (): ProfileFieldValue => props.field;
    return (
        <Switch
            fallback={
                <span class="user-profile-field-value user-profile-field-text">
                    <ExternalAccountIcon subtype={field().site} />
                    {field().text}
                    <Show when={field().type === profile_field_types.external_account}>
                        <CopyButton
                            text={field().text}
                            label={$t({defaultMessage: "Copy value"})}
                        />
                    </Show>
                </span>
            }
        >
            <Match when={field().user_ids}>
                {(user_ids) => <UserChips user_ids={user_ids()} />}
            </Match>
            <Match when={field().url}>
                {(url) => (
                    <span class="user-profile-field-value user-profile-field-text">
                        <a
                            class="user-profile-field-link"
                            href={url()}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <ExternalAccountIcon subtype={field().site} />
                            {field().text}
                        </a>
                        <Show when={field().type === profile_field_types.url}>
                            <CopyButton text={url()} label={$t({defaultMessage: "Copy URL"})} />
                        </Show>
                    </span>
                )}
            </Match>
            <Match when={field().rendered_value}>
                {(html) => <RenderedFieldValue html={html()} class="user-profile-field-value" />}
            </Match>
        </Switch>
    );
}

function DetailRow(props: {name: string; children: JSX.Element; class?: string}): JSX.Element {
    return (
        <div class={["user-profile-field", props.class ?? ""]}>
            <dt class="user-profile-field-name">{props.name}</dt>
            <dd class="user-profile-field-dd">{props.children}</dd>
        </div>
    );
}

export function UserProfileFields(props: {user: User; now: Date}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const fields = createMemo(() => profile_field_values(state, user()));
    const local_time = (): string | undefined =>
        user_local_time(user(), props.now, state.user_settings.twenty_four_hour_time);
    return (
        <dl class="user-profile-fields">
            <Show when={user().delivery_email}>
                {(email) => (
                    <DetailRow name={$t({defaultMessage: "Email"})} class="user-profile-email">
                        <span class="user-profile-field-value">{email()}</span>
                    </DetailRow>
                )}
            </Show>
            <DetailRow name={$t({defaultMessage: "User ID"})} class="user-profile-user-id">
                <span class="user-profile-field-value">{user().user_id}</span>
            </DetailRow>
            <DetailRow name={$t({defaultMessage: "Role"})} class="user-profile-role">
                <span class="user-profile-field-value">{profile_role_text(user())}</span>
            </DetailRow>
            <Show when={date_joined_text(user())}>
                {(date) => (
                    <DetailRow
                        name={
                            user().is_bot
                                ? $t({defaultMessage: "Created"})
                                : user().is_imported_stub
                                  ? $t({defaultMessage: "Account imported"})
                                  : $t({defaultMessage: "Joined"})
                        }
                        class="user-profile-date-joined"
                    >
                        <span class="user-profile-field-value">{date()}</span>
                    </DetailRow>
                )}
            </Show>
            <Show when={local_time()}>
                {(time) => (
                    <DetailRow
                        name={$t({defaultMessage: "Local time"})}
                        class="user-profile-local-time"
                    >
                        <span class="user-profile-field-value">{time()}</span>
                    </DetailRow>
                )}
            </Show>
            <Show
                when={user().is_bot}
                fallback={
                    <For each={fields()}>
                        {(field) => (
                            <DetailRow name={field.name} class="user-profile-custom-field">
                                <FieldValue field={field} />
                            </DetailRow>
                        )}
                    </For>
                }
            >
                <Show when={bot_type_text(user().bot_type)}>
                    {(bot_type) => (
                        <DetailRow
                            name={$t({defaultMessage: "Bot type"})}
                            class="user-profile-bot-type"
                        >
                            <span class="user-profile-field-value">{bot_type()}</span>
                        </DetailRow>
                    )}
                </Show>
                <Show when={user().bot_owner_id}>
                    {(owner_id) => (
                        <DetailRow name={$t({defaultMessage: "Owner"})} class="user-profile-owner">
                            <UserChips user_ids={[owner_id()]} />
                        </DetailRow>
                    )}
                </Show>
            </Show>
        </dl>
    );
}
