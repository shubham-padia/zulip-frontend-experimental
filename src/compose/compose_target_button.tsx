// The arrow of the compose box's recipient row. While the box sends
// to a conversation that the app does not show, it is a button that
// goes there, as the web app's conversation-arrow.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronRightIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";

import type {ComposeRecipient} from "./compose_recipient.ts";
import type {ComposeTarget} from "./compose_target.ts";
import "./compose_target_button.css";
import {topic_to_send} from "./compose_validate.ts";

const intro_notice = "intro_go_to_conversation_tooltip";

// Whether there are messages to go to, as far as the client knows.
function is_known_conversation(
    recipient: ComposeRecipient,
    state: Pick<AppState, "topics" | "recent_dm_conversations" | "current_user_id">,
): boolean {
    if (recipient.kind === "dm") {
        const key = pm_lookup_key_from_user_ids(recipient.user_ids, state.current_user_id);
        return state.recent_dm_conversations[key] !== undefined;
    }
    if (recipient.channel_id === undefined) {
        return false;
    }
    const topic = topic_to_send(recipient.topic).toLowerCase();
    return (
        state.topics[recipient.channel_id]?.some(
            (summary) => summary.topic.toLowerCase() === topic,
        ) === true
    );
}

// What the user sees instead, where the view includes the
// conversation.
function current_view_text(
    narrow: Narrow | undefined,
    recipient: ComposeRecipient,
): string | undefined {
    if (narrow?.kind === "combined_feed") {
        return $t({defaultMessage: "Currently viewing your combined feed."});
    }
    if (recipient.kind === "channel") {
        return narrow?.kind === "channel" && narrow.channel_id === recipient.channel_id
            ? $t({defaultMessage: "Currently viewing the entire channel."})
            : undefined;
    }
    const [term, ...others] = narrow?.kind === "filter" ? narrow.terms : [];
    return others.length === 0 && term?.operator === "is" && term.operand === "dm" && !term.negated
        ? $t({defaultMessage: "Currently viewing all direct messages."})
        : undefined;
}

type ComposeTargetProps = {
    target: ComposeTarget;
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: Narrow | undefined;
    recipient: ComposeRecipient;
    // Banners above the row, which the introduction would cover.
    has_banners: boolean;
};

function GoToConversationButton(props: ComposeTargetProps): JSX.Element {
    const {state, actions} = use_app();
    const tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});
    // Shown once by itself, to introduce the button.
    const intro = create_tooltip({placement: "top"});
    let button: HTMLButtonElement | undefined;

    const wants_intro = createMemo(
        () =>
            state.one_time_notices[intro_notice] === true &&
            !props.has_banners &&
            is_known_conversation(props.recipient, state),
    );
    createEffect(wants_intro, (wanted) => {
        if (!wanted || button === undefined) {
            return;
        }
        intro.show(button);
        void (async () => {
            try {
                await actions.mark_one_time_notice_as_read(intro_notice);
            } catch {
                // It shows again another time.
            }
        })();
    });

    return (
        <>
            <button
                {...tooltip.anchor_props}
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="compose-target-button"
                aria-label={$t({defaultMessage: "Go to conversation"})}
                aria-describedby={intro.described_by() ?? tooltip.described_by()}
                onPointerEnter={(event) => {
                    if (intro.described_by() === undefined) {
                        tooltip.anchor_props.onPointerEnter(event);
                    }
                }}
                onClick={() => {
                    intro.hide();
                    tooltip.hide();
                    props.target.go();
                }}
            >
                <ChevronRightIcon class="compose-target-icon" />
            </button>
            <tooltip.Tooltip>
                {() => (
                    <>
                        {$t({defaultMessage: "Go to conversation"})}
                        <TooltipHotkeys keys={["Ctrl", "."]} />
                        <Show when={current_view_text(props.narrow, props.recipient)}>
                            {(text) => <div class="compose-target-view">{text()}</div>}
                        </Show>
                    </>
                )}
            </tooltip.Tooltip>
            <intro.Tooltip>
                {() => (
                    <>
                        {$t({
                            defaultMessage:
                                "Click here to go to the conversation you're composing to.",
                        })}
                        <TooltipHotkeys keys={["Ctrl", "."]} />
                    </>
                )}
            </intro.Tooltip>
        </>
    );
}

export function ComposeTargetButton(props: ComposeTargetProps): JSX.Element {
    return (
        <Show
            when={props.target.is_elsewhere()}
            fallback={<span class="compose-recipient-divider" aria-hidden="true" />}
        >
            <GoToConversationButton {...props} />
        </Show>
    );
}
