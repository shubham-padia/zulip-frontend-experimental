// Who created a channel or user group and when, as zulip/zulip's
// creator_details.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {intl} from "../../i18n.ts";
import {$t_jsx} from "../../t_jsx.tsx";

import {SettingsUserPill} from "./settings_user_pill.tsx";

export function CreationDetails(props: {
    creator_id: number | null;
    // In seconds, as the API gives it.
    date_created: number;
}): JSX.Element {
    // Isolated, so that its parts stay together in a sentence of the
    // other direction.
    const creation_date = (): JSX.Element => (
        <bdi>{intl.formatDate(props.date_created * 1000, {dateStyle: "medium"})}</bdi>
    );
    return (
        <Show
            when={props.creator_id !== null ? {user_id: props.creator_id} : undefined}
            fallback={$t_jsx(
                {defaultMessage: "Created on <z-date-created></z-date-created>."},
                {"z-date-created": () => creation_date()},
            )}
        >
            {(creator) => (
                <>
                    {$t_jsx(
                        {
                            defaultMessage:
                                "Created by <z-user></z-user> on <z-date-created></z-date-created>.",
                        },
                        {
                            "z-user": () => <SettingsUserPill user_id={creator().user_id} />,
                            "z-date-created": () => creation_date(),
                        },
                    )}
                </>
            )}
        </Show>
    );
}
