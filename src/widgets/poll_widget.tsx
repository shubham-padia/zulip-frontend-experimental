// A poll, as in zulip/zulip's web/src/poll_widget.ts (Apache-2.0):
// everyone may vote and add options, and the poll's author may
// change its question.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {get_display_full_name} from "../people.ts";
import {use_app} from "../state/app_context.ts";

import {EditableWidgetTitle} from "./widget_controls.tsx";
import type {Poll, WidgetOutboundData} from "./widget_data.ts";
import {next_idx} from "./widget_data.ts";

export function PollWidget(props: {
    poll: Poll;
    sender_id: number;
    send: (data: WidgetOutboundData) => void;
}): JSX.Element {
    const {state} = use_app();
    const [new_option, set_new_option] = createSignal("");
    const is_my_poll = (): boolean => props.sender_id === state.current_user_id;
    const option_exists = createMemo(() =>
        props.poll.options.some(({option}) => option === new_option().trim()),
    );

    function voter_names(voter_ids: number[]): string {
        return voter_ids.map((user_id) => get_display_full_name(user_id, state)).join(", ");
    }

    function add_option(): void {
        const option = new_option().trim();
        if (option === "" || option_exists()) {
            return;
        }
        set_new_option("");
        props.send({
            type: "new_option",
            idx: next_idx(props.poll, state.current_user_id),
            option,
        });
    }

    return (
        <div class="message-widget poll-widget">
            <EditableWidgetTitle
                title={props.poll.question}
                can_edit={is_my_poll()}
                start_editing={props.poll.question === ""}
                placeholder={$t({defaultMessage: "Add question"})}
                edit_label={$t({defaultMessage: "Edit question"})}
                on_save={(question) => {
                    props.send({type: "question", question});
                }}
            />
            <Show when={!is_my_poll() && props.poll.question.trim() === ""}>
                <p class="widget-notice">
                    {$t({
                        defaultMessage:
                            "We are about to have a poll.  Please wait for the question.",
                    })}
                </p>
            </Show>
            <ul class="poll-options">
                <For each={props.poll.options} keyed={(option) => option.key}>
                    {(option) => {
                        const voted = (): boolean =>
                            option().voter_ids.includes(state.current_user_id);
                        return (
                            <li class="poll-option">
                                <button
                                    type="button"
                                    class={["poll-vote", {"poll-vote-mine": voted()}]}
                                    aria-pressed={voted() ? "true" : "false"}
                                    aria-label={$t(
                                        {
                                            defaultMessage:
                                                "{count, plural, one {# vote} other {# votes}} for {option}",
                                        },
                                        {count: option().voter_ids.length, option: option().option},
                                    )}
                                    onClick={() => {
                                        props.send({
                                            type: "vote",
                                            key: option().key,
                                            vote: voted() ? -1 : 1,
                                        });
                                    }}
                                >
                                    {option().voter_ids.length}
                                </button>
                                <span class="poll-option-text">{option().option}</span>
                                <Show when={option().voter_ids.length > 0}>
                                    <span class="poll-voters">
                                        ({voter_names(option().voter_ids)})
                                    </span>
                                </Show>
                            </li>
                        );
                    }}
                </For>
            </ul>
            <div class="widget-add-bar">
                <input
                    type="text"
                    class="widget-input poll-new-option"
                    placeholder={$t({defaultMessage: "New option"})}
                    aria-label={$t({defaultMessage: "New option"})}
                    value={new_option()}
                    onInput={(event) => {
                        set_new_option(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === "Enter" && !event.isComposing) {
                            event.preventDefault();
                            add_option();
                        } else if (event.key === "Escape") {
                            set_new_option("");
                        }
                    }}
                />
                <Button
                    variant="secondary"
                    size="small"
                    class="poll-add-option"
                    disabled={option_exists()}
                    data-tooltip={
                        option_exists() ? $t({defaultMessage: "Option already present."}) : ""
                    }
                    onClick={add_option}
                >
                    {$t({defaultMessage: "Add option"})}
                </Button>
            </div>
        </div>
    );
}
