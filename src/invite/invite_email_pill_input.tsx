// The emails to invite, as pills, as zulip/zulip's web/src/
// email_pill.ts (Apache-2.0): Enter or pasting makes pills of the
// emails typed, one on each line or comma-separated, and leaves what
// is not an email marked to fix.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {PillInput} from "../pills/pill_input.tsx";

import type {EmailPill} from "./invite_form.ts";
import {add_email_pills} from "./invite_form.ts";

export function InviteEmailPillInput(props: {
    pills: readonly EmailPill[];
    on_change: (pills: EmailPill[]) => void;
    text: string;
    on_text_change: (text: string) => void;
    id: string;
}): JSX.Element {
    return (
        <PillInput<never>
            pills={props.pills.map((pill) => ({
                key: pill.address,
                name: pill.name === undefined ? pill.address : `${pill.name} <${pill.address}>`,
                class: "invite-email-pill",
            }))}
            on_remove={(index) => {
                props.on_change(props.pills.filter((_, i) => i !== index));
            }}
            get_suggestions={() => []}
            on_choose={() => {
                // There are no suggestions to choose.
            }}
            render_suggestion={() => undefined}
            suggestions_label={$t({defaultMessage: "Emails"})}
            placeholder=""
            label={$t({defaultMessage: "Emails to invite"})}
            input_label={$t({defaultMessage: "Emails (one on each line or comma-separated)"})}
            id={props.id}
            text={props.text}
            on_text_change={props.on_text_change}
            flag_invalid_paste
            create_pills_from_text={(text) => {
                const {pills, rest} = add_email_pills(props.pills, text);
                props.on_change(pills);
                return rest;
            }}
        />
    );
}
