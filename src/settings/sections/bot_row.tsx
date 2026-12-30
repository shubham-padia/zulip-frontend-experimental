// One bot of the bots sections, as zulip/zulip's
// settings_bot_list_row.hbs (Apache-2.0). Pressing it opens its
// details below, in the table.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {ChevronRightIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {role_name} from "../../user_roles.ts";
import {SettingsUserPill, UserPillContent} from "../controls/settings_user_pill.tsx";
import {RichRowCell, RichRowPicture} from "../rich_rows.tsx";

import {BotDetails} from "./bot_details.tsx";
import {bot_owner, bot_type_label} from "./bots_data.ts";
import type {BotDialog} from "./bots_section_dialogs.tsx";

export const BOT_TABLE_COLUMNS = 5;

export function BotRow(props: {
    bot: User;
    is_open: boolean;
    on_toggle: () => void;
    open_dialog: (dialog: BotDialog) => void;
}): JSX.Element {
    const {state} = use_app();
    const details_id = createUniqueId();
    let details: HTMLTableRowElement | undefined;
    createEffect(
        () => props.is_open,
        (is_open) => {
            if (is_open) {
                details?.scrollIntoView({block: "nearest"});
            }
        },
        {defer: true},
    );
    return (
        <>
            <tr
                class={[
                    "settings-table-row settings-bot-row",
                    {
                        "settings-bot-row-inactive": !props.bot.is_active,
                        "settings-bot-row-open": props.is_open,
                    },
                ]}
                // For the mouse; keys and screen readers use the name.
                onClick={(event) => {
                    // Not after the user has selected the email.
                    if (
                        event.target.closest("button") === null &&
                        window.getSelection()?.isCollapsed !== false
                    ) {
                        props.on_toggle();
                    }
                }}
            >
                <RichRowCell
                    sign={<RichRowPicture user_id={props.bot.user_id} />}
                    name={
                        <button
                            type="button"
                            class="card-button settings-user-pill"
                            aria-expanded={props.is_open ? "true" : "false"}
                            aria-controls={props.is_open ? details_id : undefined}
                            onClick={props.on_toggle}
                        >
                            <UserPillContent
                                user_id={props.bot.user_id}
                                mark_current_user={false}
                                has_picture={false}
                            />
                        </button>
                    }
                    detail={
                        <span dir="ltr" class="user-email">
                            {props.bot.email}
                        </span>
                    }
                />
                <td class="settings-table-cell">{role_name(props.bot.role)}</td>
                <td class="settings-table-cell settings-bots-owner-column">
                    <Show
                        when={bot_owner(state, props.bot)}
                        fallback={$t({defaultMessage: "No owner"})}
                    >
                        {(owner) => (
                            <SettingsUserPill user_id={owner().user_id} mark_current_user={false} />
                        )}
                    </Show>
                </td>
                <td class="settings-table-cell settings-table-cell-wide-only">
                    {bot_type_label(props.bot.bot_type)}
                </td>
                <td class="settings-table-cell settings-table-actions-cell">
                    <ChevronRightIcon class="settings-bot-row-chevron" />
                </td>
            </tr>
            <Show when={props.is_open}>
                <tr
                    ref={(element) => {
                        details = element;
                    }}
                    id={details_id}
                    class="settings-bot-details-row"
                >
                    <td class="settings-bot-details-cell" colspan={BOT_TABLE_COLUMNS}>
                        <BotDetails bot={props.bot} open_dialog={props.open_dialog} />
                    </td>
                </tr>
            </Show>
        </>
    );
}
