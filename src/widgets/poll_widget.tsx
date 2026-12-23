// A poll, as in zulip/zulip's web/src/poll_widget.ts (Apache-2.0):
// everyone may vote and add options, and the poll's author may
// change its question. A bar behind each option shows its share of the
// votes.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, flush, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, PlusIcon} from "../icons.tsx";
import {get_display_full_name} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {EditableWidgetTitle} from "./widget_controls.tsx";
import type {Poll, WidgetOutboundData} from "./widget_data.ts";
import {create_next_idx} from "./widget_data.ts";
import {create_widget_text} from "./widget_text.ts";

const MAX_PICTURES = 3;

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

    const vote_count = createMemo(() =>
        props.poll.options.reduce((sum, {voter_ids}) => sum + voter_ids.length, 0),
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

    // The first few, whose pictures show.
    function shown_voters(voter_ids: number[]): number[] {
        return voter_ids
            .filter((user_id) => state.users[user_id] !== undefined)
            .slice(0, MAX_PICTURES);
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
                                    <span
                                        class="poll-share"
                                        style={{
                                            width: `${(option().voter_ids.length / Math.max(vote_count(), 1)) * 100}%`,
                                        }}
                                    />
                                    <span class="poll-check">
                                        <Show when={voted()}>
                                            <CheckIcon class="app-icon" />
                                        </Show>
                                    </span>
                                    <span class="poll-option-text">{option().option}</span>{" "}
                                    <span class="poll-voters">
                                        <For each={shown_voters(option().voter_ids)}>
                                            {(user_id) => (
                                                <UserPicture class="poll-voter" user_id={user_id} />
                                            )}
                                        </For>
                                    </span>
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
                        {defaultMessage: "{count, plural, one {# vote} other {# votes}}"},
                        {count: vote_count()},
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
