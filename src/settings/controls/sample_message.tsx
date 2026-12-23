// A message as the feed draws it, below the font size and the line
// spacing, which show in it as soon as they change.

import "./sample_message.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";

export function SampleMessage(): JSX.Element {
    const {state} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[state.current_user_id];
    return (
        <div class="sample-message">
            <img
                class="sample-message-picture"
                src={user()?.avatar_url ?? `/avatar/${state.current_user_id}`}
                alt=""
            />
            <div class="sample-message-content">
                <div class="sample-message-name">{user()?.full_name}</div>
                {$t({
                    defaultMessage:
                        "This is how messages will look. A longer one, such as this, goes on to a second line, where the line spacing shows.",
                })}
            </div>
        </div>
    );
}
