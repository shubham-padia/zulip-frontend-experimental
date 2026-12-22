// Who created a channel or user group and when, as zulip/zulip's
// creator_details.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {intl} from "../../i18n.ts";

import {rich_t} from "./rich_message.tsx";
import {SettingsUserPill} from "./settings_user_pill.tsx";

export function CreationDetails(props: {
    creator_id: number | null;
    // In seconds, as the API gives it.
    date_created: number;
}): JSX.Element {
    const creation_date = (): string =>
        intl.formatDate(props.date_created * 1000, {dateStyle: "medium"});
    return (
        <Show
            when={props.creator_id !== null ? {user_id: props.creator_id} : undefined}
            fallback={rich_t(
                {defaultMessage: "Created on <z-date-created></z-date-created>."},
                {"z-date-created": () => creation_date()},
            )}
        >
            {(creator) => (
                <>
                    {rich_t(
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
