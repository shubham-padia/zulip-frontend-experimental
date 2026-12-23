// The first row of the open compose box: where the message goes, with
// what is wrong about that below it, and the button to close the box.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {ChannelInfo} from "../state/types.ts";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";

import {ChannelPicker} from "./channel_picker.tsx";
import type {ComposeRecipient} from "./compose_recipient.ts";
import type {ComposeFocus} from "./compose_state.ts";
import type {ComposeTarget} from "./compose_target.ts";
import {ComposeTargetButton} from "./compose_target_button.tsx";
import type {ComposeField} from "./compose_validate.ts";
import {DmRecipientInput} from "./dm_recipient_input.tsx";
import {RecipientError} from "./recipient_error.tsx";
import {TopicInput} from "./topic_input.tsx";

export function ComposeRecipientRow(props: {
    recipient: ComposeRecipient;
    channel: ChannelInfo | undefined;
    // Empty in a channel whose messages all go to the empty topic.
    topic: string;
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: Narrow | undefined;
    target: ComposeTarget;
    has_banners: boolean;
    // Shown at the end, before the button that closes the box.
    tools: JSX.Element;
    // Whether closing the box saves a draft.
    has_savable_content: boolean;
    // The id of the error, which the fields name as their description.
    hint_id: string;
    error: string | undefined;
    is_dm_permission_error: boolean;
    field_error: (field: ComposeField) => string | undefined;
    // Whether the field with the error shakes, after a failed send.
    is_shaking: boolean;
    on_shake_end: () => void;
    refs: {
        channel: (element: HTMLButtonElement) => void;
        topic: (element: HTMLInputElement) => void;
        dm: (element: HTMLInputElement) => void;
    };
    on_change: (recipient: ComposeRecipient) => void;
    on_topic_focus_change: (focused: boolean) => void;
    focus_field: (field: ComposeFocus) => void;
    // Leaves the cursor where it was in the message.
    focus_message: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    // As the web app's close button tooltip, which says whether
    // closing saves a draft.
    const close_tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});

    // The people who sent the view's loaded messages, as the web
    // app's narrow participants, for the topic field to offer.
    const participant_ids = (): number[] => {
        const ids = new Set<number>();
        const message_ids =
            props.narrow === undefined
                ? []
                : (state.narrows[narrow_key(props.narrow)]?.message_ids ?? []);
        for (const message_id of message_ids) {
            const sender_id = state.messages[message_id]?.sender_id;
            if (sender_id !== undefined && state.users[sender_id]?.is_bot !== true) {
                ids.add(sender_id);
            }
        }
        return [...ids];
    };

    // As the web app's recipient dropdown: a channel moves on to the
    // topic; direct messages move on to the recipients while there
    // are none, else to the message.
    function choose_direct_message(): void {
        const current = props.recipient;
        if (current.kind === "dm") {
            props.focus_field(current.user_ids.length === 0 ? "dm" : "content");
            return;
        }
        props.on_change({kind: "dm", user_ids: []});
        props.focus_field("dm");
    }

    return (
        <>
            <div
                class={[
                    "compose-recipient-row",
                    {
                        "compose-recipient-row-quiet":
                            props.target.is_here() && props.error === undefined,
                    },
                ]}
            >
                {/* First, and shown last, so that Tab goes from the
                    recipient to the message, as in Zulip. */}
                {props.tools}
                <IconButton
                    {...close_tooltip.anchor_props}
                    class="compose-close-button"
                    label={$t({defaultMessage: "Cancel compose"})}
                    tooltip={false}
                    icon={CloseIcon}
                    onClick={() => {
                        props.on_close();
                    }}
                >
                    <close_tooltip.Tooltip>
                        {() => (
                            <>
                                {props.has_savable_content
                                    ? $t({
                                          defaultMessage: "Cancel compose and save draft",
                                      })
                                    : $t({defaultMessage: "Cancel compose"})}
                                <TooltipHotkeys keys={["Esc"]} />
                            </>
                        )}
                    </close_tooltip.Tooltip>
                </IconButton>
                <ChannelPicker
                    channel_id={props.channel?.stream_id}
                    is_dm={props.recipient.kind === "dm"}
                    on_select={(channel_id) => {
                        props.on_change({kind: "channel", channel_id, topic: props.topic});
                        props.focus_field("topic");
                    }}
                    on_select_dm={choose_direct_message}
                    error_id={
                        props.field_error("channel") === undefined ? undefined : props.hint_id
                    }
                    shaking={props.is_shaking && props.field_error("channel") !== undefined}
                    on_shake_end={() => {
                        props.on_shake_end();
                    }}
                    ref={props.refs.channel}
                />
                <ComposeTargetButton
                    target={props.target}
                    narrow={props.narrow}
                    recipient={props.recipient}
                    has_banners={props.has_banners}
                />
                <Switch>
                    <Match when={props.recipient.kind === "channel"}>
                        <TopicInput
                            channel_id={props.channel?.stream_id}
                            value={props.topic}
                            on_input={(value) => {
                                props.on_change({
                                    kind: "channel",
                                    channel_id: props.channel?.stream_id,
                                    topic: value,
                                });
                            }}
                            on_enter={() => {
                                props.focus_message();
                            }}
                            on_focus_change={props.on_topic_focus_change}
                            participant_ids={participant_ids()}
                            on_select_person={(user_id) => {
                                props.on_change({kind: "dm", user_ids: [user_id]});
                                props.focus_field("content");
                            }}
                            error_id={
                                props.field_error("topic") === undefined ? undefined : props.hint_id
                            }
                            shaking={props.is_shaking && props.field_error("topic") !== undefined}
                            on_shake_end={() => {
                                props.on_shake_end();
                            }}
                            ref={props.refs.topic}
                            new_topic_button
                            names_empty_topic
                        />
                    </Match>
                    <Match when={props.recipient.kind === "dm"}>
                        <DmRecipientInput
                            user_ids={(() => {
                                const current = props.recipient;
                                return current.kind === "dm" ? current.user_ids : [];
                            })()}
                            on_change={(user_ids) => {
                                props.on_change({kind: "dm", user_ids});
                            }}
                            on_enter={() => {
                                props.focus_message();
                            }}
                            error_id={props.error === undefined ? undefined : props.hint_id}
                            shaking={props.is_shaking && props.field_error("dm") !== undefined}
                            on_shake_end={() => {
                                props.on_shake_end();
                            }}
                            ref={props.refs.dm}
                        />
                    </Match>
                </Switch>
            </div>
            <Show when={props.error}>
                {(message) => (
                    <RecipientError
                        id={props.hint_id}
                        message={message()}
                        is_dm_permission_error={props.is_dm_permission_error}
                    />
                )}
            </Show>
        </>
    );
}
