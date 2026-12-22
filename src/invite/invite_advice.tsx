// What to do before inviting, and after invitations fail, as
// zulip/zulip's web/templates/modal_banner/invite_users_tips.hbs and
// web/templates/invitation_failed_error.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import type {InvitationFailure} from "../api/invites.ts";
import {group_setting_value_schema} from "../api/register.ts";
import {$t, $t_parts} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

import {close_invite_dialog} from "./invite_state.ts";

// A link to another part of the app, which closes the dialog.
function app_link(href: string): (parts: JSX.Element) => JSX.Element {
    return (parts) => (
        <a
            class="invite-advice-link"
            href={href}
            onClick={() => {
                close_invite_dialog();
            }}
        >
            {parts}
        </a>
    );
}

function external_link(href: string): (parts: JSX.Element) => JSX.Element {
    return (parts) => (
        <a class="invite-advice-link" href={href} target="_blank" rel="noopener noreferrer">
            {parts}
        </a>
    );
}

function has_billing_access(state: AppState): boolean {
    const group = read_setting(
        state.settings_data,
        "realm_can_manage_billing_group",
        group_setting_value_schema,
    );
    return group !== undefined && is_user_in_setting_group(group, state.current_user_id, state);
}

export function InviteFailureAdvice(props: {failure: InvitationFailure}): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    const license_links = (): Record<string, (parts: JSX.Element) => JSX.Element> => ({
        "z-link-billing": external_link(server_page_url("/billing/")),
        "z-link-help-page": external_link(server_page_url("/help/deactivate-or-reactivate-a-user")),
    });
    return (
        <>
            <Show when={props.failure.daily_limit_reached}>
                <p class="invite-banner-text">
                    {$t_parts(
                        {
                            defaultMessage:
                                "Please <z-link-support>contact support</z-link-support> for an exception or <z-link-invite-help>add users with a reusable invite link</z-link-invite-help>.",
                        },
                        {
                            "z-link-support": external_link(
                                "https://zulip.com/help/contact-support",
                            ),
                            "z-link-invite-help": external_link(
                                "https://zulip.com/help/invite-new-users#create-a-reusable-invitation-link",
                            ),
                        },
                    )}
                </p>
            </Show>
            <Show when={props.failure.errors.some((error) => error[2])}>
                <p class="invite-banner-text">
                    <Show
                        when={is_organization_admin(state)}
                        fallback={$t({
                            defaultMessage:
                                "Organization administrators can reactivate deactivated users.",
                        })}
                    >
                        {$t_parts(
                            {
                                defaultMessage:
                                    "You can reactivate deactivated users from <z-link>organization settings</z-link>.",
                            },
                            {"z-link": app_link("#organization/users/deactivated")},
                        )}
                    </Show>
                </p>
            </Show>
            <Show when={props.failure.license_limit_reached}>
                <p class="invite-banner-text">
                    <Show
                        when={has_billing_access(state)}
                        fallback={$t_parts(
                            {
                                defaultMessage:
                                    "Please ask a user with billing permission to <z-link-billing>increase the number of licenses</z-link-billing> or <z-link-help-page>deactivate inactive users</z-link-help-page>, and try again.",
                            },
                            license_links(),
                        )}
                    >
                        {$t_parts(
                            {
                                defaultMessage:
                                    "To invite users, please <z-link-billing>increase the number of licenses</z-link-billing> or <z-link-help-page>deactivate inactive users</z-link-help-page>.",
                            },
                            license_links(),
                        )}
                    </Show>
                </p>
            </Show>
        </>
    );
}

// The setup steps an administrator has yet to do, which make a better
// first impression on the people they invite.
export function InviteSetupTips(): JSX.Element {
    const {state} = use_app();
    const lacks_description = (): boolean => {
        const description = read_setting(state.settings_data, "realm_description", z.string());
        // An import describes the organization by where it is from.
        return (
            description === "" ||
            (description !== undefined &&
                /^Organization imported from [A-Za-z]+[!.]$/.test(description))
        );
    };
    const lacks_icon = (): boolean =>
        read_setting(state.settings_data, "realm_icon_source", z.string()) === "G";
    const lacks_profile_fields = (): boolean => state.custom_profile_fields.length === 0;
    const is_shown = (): boolean =>
        is_organization_admin(state) &&
        state.realm.demo_organization_scheduled_deletion_date === undefined &&
        (lacks_description() || lacks_icon() || lacks_profile_fields());
    return (
        <Show when={is_shown()}>
            <div class="invite-banner invite-banner-info invite-setup-tips">
                <p class="invite-banner-text">
                    {$t({
                        defaultMessage:
                            "You may want to complete the following setup steps prior to inviting users:",
                    })}
                </p>
                <ul class="invite-banner-list">
                    <Show when={lacks_description()}>
                        <li>
                            {$t_parts(
                                {
                                    defaultMessage:
                                        "<z-link>Configure</z-link> your organization's login page.",
                                },
                                {"z-link": app_link("#organization/organization-profile")},
                            )}
                        </li>
                    </Show>
                    {/* As in the web app, one step for the organization's
                        profile at a time. */}
                    <Show when={!lacks_description() && lacks_icon()}>
                        <li>
                            {$t_parts(
                                {
                                    defaultMessage:
                                        "<z-link>Upload a profile picture</z-link> for your organization.",
                                },
                                {"z-link": app_link("#organization/organization-profile")},
                            )}
                        </li>
                    </Show>
                    <Show when={lacks_profile_fields()}>
                        <li>
                            {$t_parts(
                                {
                                    defaultMessage:
                                        "Configure <z-link-1>default new user settings</z-link-1> and <z-link-2>custom profile fields</z-link-2>.",
                                },
                                {
                                    "z-link-1": app_link(
                                        "#organization/organization-level-user-defaults",
                                    ),
                                    "z-link-2": app_link("#organization/profile-field-settings"),
                                },
                            )}
                        </li>
                    </Show>
                </ul>
            </div>
        </Show>
    );
}
