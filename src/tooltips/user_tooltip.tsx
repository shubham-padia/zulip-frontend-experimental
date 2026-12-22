// The tooltip of a user list row, or of a direct message conversation
// in the left sidebar, as zulip/zulip's buddy_data.get_title_data and
// web/templates/buddy_list_tooltip_content.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {get_recipient_names} from "../people.ts";
import {last_seen_status} from "../popovers/user_card_data.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";
import "./user_tooltip.css";

export type UserTooltipData = {
    name: string;
    show_you: boolean;
    is_unsubscribed_participant: boolean;
    // The lines under the name, such as the status text and when
    // the user was last active.
    lines: string[];
    // Whether the lines say the user is deactivated, which is shown
    // in italics.
    is_deactivated: boolean;
};

type TooltipState = Pick<
    AppState,
    | "users"
    | "current_user_id"
    | "muted_user_ids"
    | "presences"
    | "realm"
    | "user_settings"
    | "user_status_texts"
>;

// user_ids are a conversation's other participants, or just the
// current user. should_show_status is false where the row already
// shows the whole status text.
export function get_user_tooltip_data(
    state: TooltipState,
    user_ids: readonly number[],
    options: {should_show_status: boolean; is_unsubscribed_participant: boolean; now: Date},
): UserTooltipData {
    const others = user_ids.filter((user_id) => user_id !== state.current_user_id);
    if (others.length > 1) {
        return {
            name: new Intl.ListFormat(intl.locale, {style: "long", type: "conjunction"}).format(
                get_recipient_names(user_ids, state),
            ),
            show_you: false,
            is_unsubscribed_participant: false,
            lines: [],
            is_deactivated: false,
        };
    }
    const user_id = others[0] ?? state.current_user_id;
    const user = state.users[user_id];
    const is_deactivated = user?.is_active === false;
    const data: UserTooltipData = {
        name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
        show_you: user_id === state.current_user_id,
        is_unsubscribed_participant: false,
        lines: [],
        is_deactivated,
    };
    if (user?.is_bot === true) {
        const owner = user.bot_owner_id === null ? undefined : state.users[user.bot_owner_id];
        if (owner !== undefined) {
            data.lines.push($t({defaultMessage: "Owner: {name}"}, {name: owner.full_name}));
        }
        if (is_deactivated) {
            data.lines.push($t({defaultMessage: "This bot has been deactivated."}));
        }
        return {...data, show_you: false};
    }
    if (is_deactivated) {
        data.lines.push($t({defaultMessage: "This user has been deactivated."}));
        return data;
    }
    data.is_unsubscribed_participant = options.is_unsubscribed_participant;
    const status_text = state.user_status_texts[user_id];
    if (options.should_show_status && status_text !== undefined && status_text !== "") {
        data.lines.push(status_text);
    }
    data.lines.push(last_seen_status(state, user_id, options.now));
    return data;
}

export function UserTooltipContent(props: {
    user_ids: readonly number[];
    should_show_status: boolean;
    is_unsubscribed_participant: boolean;
    now: Date;
}): JSX.Element {
    const {state} = use_app();
    const data = (): UserTooltipData =>
        get_user_tooltip_data(state, props.user_ids, {
            should_show_status: props.should_show_status,
            is_unsubscribed_participant: props.is_unsubscribed_participant,
            now: props.now,
        });
    return (
        <div class="user-tooltip">
            <div class="user-tooltip-name">
                {data().name}
                <Show when={data().show_you}>
                    {" "}
                    <span class="user-tooltip-note">{$t({defaultMessage: "(you)"})}</span>
                </Show>
            </div>
            <Show when={data().is_unsubscribed_participant}>
                <div class="user-tooltip-line user-tooltip-line-italic">
                    {$t({defaultMessage: "Not subscribed to this channel."})}
                </div>
            </Show>
            <For each={data().lines}>
                {(line) => (
                    <div
                        class={[
                            "user-tooltip-line",
                            {"user-tooltip-line-italic": data().is_deactivated},
                        ]}
                    >
                        {line}
                    </div>
                )}
            </For>
        </div>
    );
}
