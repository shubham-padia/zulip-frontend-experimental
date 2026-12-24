// What the user profile says about the user: details and custom
// profile fields, as zulip/zulip's user_profile_modal.hbs and
// user_custom_profile_fields.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {Button} from "../controls/button.tsx";
import {CopyButton} from "../controls/copy_button.tsx";
import {profile_field_types} from "../custom_profile_fields.ts";
import {ExternalAccountIcon} from "../external_accounts/external_account_icon.tsx";
import {$t} from "../i18n.ts";
import {CardButton} from "../popovers/card_button.tsx";
import {
    get_user_time,
    profile_field_values,
    profile_summary_fields,
} from "../popovers/user_card_data.ts";
import type {ProfileFieldValue} from "../popovers/user_card_data.ts";
import {UserChipContent} from "../popovers/user_chip.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {bot_type_text, date_joined_text} from "./user_profile_data.ts";

// Users, as chips that open their cards.
function UserChips(props: {user_ids: number[]}): JSX.Element {
    return (
        <span class="user-profile-user-chips">
            <For each={props.user_ids}>
                {(user_id) => (
                    <CardButton card={{kind: "user_card", user_id}} class="user-chip">
                        <UserChipContent user_id={user_id} />
                    </CardButton>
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
                {(html) => <RenderedText html={html()} class="user-profile-field-value" />}
            </Match>
        </Switch>
    );
}

function DetailRow(props: {
    name: string;
    children: JSX.Element;
    class?: string;
    // The value as text, for a tooltip where it is cut off.
    text?: string | undefined;
}): JSX.Element {
    return (
        <div class={["user-profile-field", props.class ?? ""]}>
            <dt class="user-profile-field-name">{props.name}</dt>
            <dd
                class="user-profile-field-dd"
                data-tooltip={props.text}
                data-tooltip-truncated={props.text === undefined ? undefined : ""}
            >
                {props.children}
            </dd>
        </div>
    );
}

function CustomFieldRow(props: {field: ProfileFieldValue; text?: string}): JSX.Element {
    return (
        <DetailRow name={props.field.name} class="user-profile-custom-field" text={props.text}>
            <FieldValue field={props.field} />
        </DetailRow>
    );
}

// The facts beside everything else: the local time, the email, and the
// custom fields that the organization shows on user cards, of which
// Zulip allows two. Long texts are left to ProfileAbout.
export function ProfileKeyFacts(props: {user: User; now: Date}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const fields = createMemo(() => profile_summary_fields(state, user()));
    const local_time = (): string | undefined =>
        get_user_time(user(), props.now, state.user_settings.twenty_four_hour_time);
    return (
        <dl class="user-profile-key-facts">
            <Show when={user().is_bot}>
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
            <Show when={user().delivery_email}>
                {(email) => (
                    <DetailRow
                        name={$t({defaultMessage: "Email"})}
                        class="user-profile-email"
                        text={email()}
                    >
                        <span class="user-profile-field-value">{email()}</span>
                    </DetailRow>
                )}
            </Show>
            <For each={user().is_bot ? [] : fields()}>
                {(field) => <CustomFieldRow field={field} text={field.text} />}
            </For>
        </dl>
    );
}

// What people say about themselves: the long text fields, over the
// whole width.
export function ProfileAbout(props: {user: User}): JSX.Element {
    const {state} = use_app();
    const fields = createMemo(() =>
        profile_field_values(state, props.user).filter(
            (field) => field.type === profile_field_types.long_text,
        ),
    );
    return (
        <Show when={fields().length > 0}>
            <dl class="user-profile-about">
                <For each={fields()}>{(field) => <CustomFieldRow field={field} />}</For>
            </dl>
        </Show>
    );
}

// With more custom fields than MAX_DETAILS, the first ones show, so
// that the channels stay in view.
const MAX_DETAILS = 7;
const FIRST_DETAILS = 5;

// The other custom fields, the date of joining and the user ID.
export function ProfileDetails(props: {user: User}): JSX.Element {
    const {state} = use_app();
    const user = (): User => props.user;
    const [show_all, set_show_all] = createSignal(false);
    const fields = createMemo(() =>
        user().is_bot
            ? []
            : profile_field_values(state, user()).filter(
                  (field) =>
                      field.type !== profile_field_types.long_text &&
                      !field.display_in_profile_summary,
              ),
    );
    const is_cut = (): boolean => fields().length > MAX_DETAILS && !show_all();
    return (
        <section class="user-profile-section">
            <h3 class="user-profile-section-heading">{$t({defaultMessage: "Details"})}</h3>
            <div class="user-profile-card">
                <dl class="user-profile-details">
                    <For each={is_cut() ? fields().slice(0, FIRST_DETAILS) : fields()}>
                        {(field) => <CustomFieldRow field={field} />}
                    </For>
                    <Show when={!is_cut()}>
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
                        <DetailRow
                            name={$t({defaultMessage: "User ID"})}
                            class="user-profile-user-id"
                        >
                            <span class="user-profile-field-value">{user().user_id}</span>
                        </DetailRow>
                    </Show>
                </dl>
                <Show when={is_cut()}>
                    <Button
                        variant="quiet"
                        size="small"
                        class="user-profile-show-all"
                        onClick={() => {
                            set_show_all(true);
                        }}
                    >
                        {$t({defaultMessage: "Show all details"})}
                    </Button>
                </Show>
            </div>
        </section>
    );
}
