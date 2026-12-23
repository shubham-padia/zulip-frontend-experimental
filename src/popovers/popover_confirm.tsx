// A question that a popover asks before an action, in place of the
// web app's confirmation dialogs. In a Popover, the confirm button
// closes it, as its items do, and the arrow keys move between the
// buttons.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {Button} from "../controls/button.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";

import "./popover_confirm.css";

export function PopoverConfirm(props: {
    question: string;
    // What the user should know before they answer, if anything.
    detail?: string | undefined;
    // The article about it in the help center.
    help_url?: string;
    confirm_label: string;
    // Whether the action destroys something.
    danger?: boolean;
    on_cancel: () => void;
    on_confirm: () => void;
}): JSX.Element {
    return (
        <div class="popover-confirm" role="group" aria-label={props.question}>
            <p class="popover-confirm-question">
                {props.question}
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </p>
            <Show when={props.detail}>
                {(detail) => <p class="popover-confirm-detail">{detail()}</p>}
            </Show>
            <div class="popover-confirm-buttons">
                <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </Button>
                <Button
                    variant={props.danger === true ? "danger" : "primary"}
                    size="small"
                    class="popover-confirm-accept"
                    onClick={() => {
                        props.on_confirm();
                    }}
                >
                    {props.confirm_label}
                </Button>
            </div>
        </div>
    );
}
