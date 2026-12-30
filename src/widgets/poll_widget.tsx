// A poll, as in zulip/zulip's web/src/poll_widget.ts (Apache-2.0):
// everyone may vote and add options, and the poll's author may
// change its question. The row of each option is filled as far as the
// people who voted chose it.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, flush, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, PlusIcon} from "../icons.tsx";
import {get_display_full_name} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {EditableWidgetTitle} from "./widget_controls.tsx";
import type {Poll, WidgetOutboundData} from "./widget_data.ts";
import {create_next_idx} from "./widget_data.ts";
import {create_widget_text} from "./widget_text.ts";

export function PollWidget(props: {
    poll: Poll;
    message: Message;
    // Whether it was sent.
    send: (data: WidgetOutboundData) => Promise<boolean>;
}): JSX.Element {
    const {state} = use_app();
    const next_idx = create_next_idx();
    const [new_option, set_new_option] = create_widget_text(
        state,
        untrack(() => props.message.id),
        "option",
    );
    const is_my_poll = (): boolean => props.message.sender_id === state.current_user_id;
    const option_exists = createMemo(() =>
        props.poll.options.some(({option}) => option === new_option().trim()),
    );

    // Those who chose at least one option, as everyone may choose several.
    const voter_count = createMemo(
        () => new Set(props.poll.options.flatMap(({voter_ids}) => voter_ids)).size,
    );
    // Whether the field for a new option is open.
    const [adding, set_adding] = createSignal(untrack(new_option) !== "");
    let option_input: HTMLInputElement | undefined;
    let start_adding_button: HTMLButtonElement | undefined;

    function start_adding(): void {
        set_adding(true);
        flush();
        option_input?.focus();
    }

    function stop_adding(): void {
        set_new_option("");
        set_adding(false);
        flush();
        start_adding_button?.focus();
    }

    function voter_names(voter_ids: number[]): string {
        return voter_ids.map((user_id) => get_display_full_name(user_id, state)).join(", ");
    }

    async function add_option(): Promise<void> {
        const option = new_option().trim();
        if (option === "" || option_exists()) {
            return;
        }
        set_new_option("");
        const is_sent = await props.send({
            type: "new_option",
            idx: next_idx(props.poll, state.current_user_id),
            option,
        });
        // To try again, unless the user went on.
        if (!is_sent && adding() && new_option() === "") {
            set_new_option(option);
        }
    }

    return (
        <div class="message-widget poll-widget">
            <EditableWidgetTitle
                message_id={props.message.id}
                title={props.poll.question}
                can_edit={is_my_poll()}
                start_editing={props.poll.question === ""}
                placeholder={$t({defaultMessage: "Add question"})}
                edit_label={$t({defaultMessage: "Edit question"})}
                on_save={async (question) => props.send({type: "question", question})}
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
                                    aria-description={voter_names(option().voter_ids)}
                                    data-tooltip={voter_names(option().voter_ids)}
                                    onClick={() => {
                                        void props.send({
                                            type: "vote",
                                            key: option().key,
                                            vote: voted() ? -1 : 1,
                                        });
                                    }}
                                >
                                    <Show when={option().voter_ids.length > 0}>
                                        <span
                                            class="poll-share"
                                            style={{
                                                width: `${(option().voter_ids.length / voter_count()) * 100}%`,
                                            }}
                                        />
                                    </Show>
                                    <span class="poll-option-name">
                                        <bdi class="poll-option-text">{option().option}</bdi>
                                        <Show when={voted()}>
                                            <CheckIcon class="app-icon poll-check" />
                                        </Show>
                                        <Show when={option().voter_ids.length > 0}>
                                            <span class="poll-voters">
                                                {voter_names(option().voter_ids)}
                                            </span>
                                        </Show>
                                    </span>{" "}
                                    <span class="poll-count">{option().voter_ids.length}</span>
                                </button>
                            </li>
                        );
                    }}
                </For>
            </ul>
            <div class="poll-footer">
                <span>
                    {$t(
                        {
                            defaultMessage:
                                "{count, plural, =0 {No votes yet} one {# person voted} other {# people voted}}",
                        },
                        {count: voter_count()},
                    )}
                </span>{" "}
                <Show when={!adding()}>
                    <button
                        ref={(element) => {
                            start_adding_button = element;
                        }}
                        type="button"
                        class="poll-start-adding"
                        onClick={start_adding}
                    >
                        <PlusIcon class="app-icon" />
                        {$t({defaultMessage: "Add option"})}
                    </button>
                </Show>
            </div>
            <Show when={adding()}>
                <div class="widget-add-bar">
                    <input
                        ref={(element) => {
                            option_input = element;
                        }}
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
                                void add_option();
                            } else if (event.key === "Escape") {
                                stop_adding();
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
                        onClick={() => {
                            void add_option();
                        }}
                    >
                        {$t({defaultMessage: "Add option"})}
                    </Button>
                </div>
            </Show>
        </div>
    );
}
