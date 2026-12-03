// The read receipts dialog, as zulip/zulip's read_receipts.ts and
// read_receipts_modal.hbs (Apache-2.0), in Frosted's dialog look:
// who has read the message, refreshed every minute while it is open.
// A person in the list opens their user card.

import "./read_receipts.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {ApiError} from "../api/client.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {UserCard} from "../popovers/user_card.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {
    READ_RECEIPTS_POLLING_INTERVAL_MS,
    is_notification_bot_message,
    read_receipt_users,
    read_receipts_info_parts,
} from "./read_receipts.ts";

type Receipts = {
    // Undefined until the first response.
    user_ids: number[] | undefined;
    // The server's reason for the last failure, if it failed.
    error: {detail: string | undefined} | undefined;
};

function ReadReceiptsInfo(props: {count: number; help_url: string}): JSX.Element {
    return (
        <For each={read_receipts_info_parts(props.count)}>
            {(part) => (
                <Show when={part.is_link} fallback={part.text}>
                    <a
                        class="read-receipts-help-link"
                        href={props.help_url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {part.text}
                    </a>
                </Show>
            )}
        </For>
    );
}

function ReadReceiptsContent(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    const {state, actions} = use_app();
    const title_id = createUniqueId();
    const [receipts, set_receipts] = createSignal<Receipts>({
        user_ids: undefined,
        error: undefined,
    });
    const [card, set_card] = createSignal<{user_id: number; anchor: HTMLElement} | undefined>(
        undefined,
    );
    const is_bot_message = (): boolean => is_notification_bot_message(props.message);
    const enabled = (): boolean => state.realm.realm_enable_read_receipts;
    const users = createMemo(() => read_receipt_users(receipts().user_ids ?? [], state));
    const help_url = (): string => new URL("/help/read-receipts", state.realm.realm_url).href;
    let dialog: HTMLDialogElement | undefined;

    const close = (): void => {
        props.message_actions.close_read_receipts();
    };

    // As in the web app, Shift+V closes the dialog it opens.
    use_hotkeys({
        keys: ["Shift+V"],
        priority: hotkey_priority.overlay,
        overlay: () => dialog,
        run() {
            close();
            return true;
        },
    });

    onSettled(() => {
        const element = dialog!;
        const opener = document.activeElement;
        try {
            element.showModal();
        } catch {
            // Without showModal, as in the unit tests' DOM, it opens
            // in place.
            element.open = true;
        }
        const message_id = untrack(() => props.message.id);
        let disposed = false;
        let request_count = 0;
        async function fetch_receipts(): Promise<void> {
            if (untrack(() => is_bot_message() || !enabled())) {
                return;
            }
            request_count += 1;
            const request = request_count;
            try {
                const user_ids = await actions.get_read_receipts(message_id);
                if (!disposed && request === request_count) {
                    set_receipts({user_ids, error: undefined});
                }
            } catch (error) {
                if (!disposed && request === request_count) {
                    set_receipts((current) => ({
                        user_ids: current.user_ids,
                        error: {
                            detail:
                                error instanceof ApiError && error.message !== ""
                                    ? error.message
                                    : undefined,
                        },
                    }));
                }
            }
        }
        void fetch_receipts();
        const timer = setInterval(() => {
            void fetch_receipts();
        }, READ_RECEIPTS_POLLING_INTERVAL_MS);
        // A link in a user card goes to another view.
        window.addEventListener("hashchange", close);
        return () => {
            disposed = true;
            clearInterval(timer);
            window.removeEventListener("hashchange", close);
            if (opener instanceof HTMLElement && opener.isConnected) {
                opener.focus();
            }
        };
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="read-receipts"
            aria-labelledby={title_id}
            data-message-id={props.message.id}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
            onClick={(event) => {
                // A click on the dialog itself is on the backdrop.
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            <div class="read-receipts-header">
                <h2 id={title_id} class="read-receipts-title">
                    {$t({defaultMessage: "Read receipts"})}
                </h2>
                <button
                    type="button"
                    class="read-receipts-close"
                    aria-label={$t({defaultMessage: "Close"})}
                    data-tooltip={$t({defaultMessage: "Close"})}
                    onClick={close}
                >
                    <CloseIcon class="read-receipts-close-icon" />
                </button>
            </div>
            <div class="read-receipts-body">
                <Switch>
                    <Match when={is_bot_message()}>
                        <p class="read-receipts-info">
                            {$t({
                                defaultMessage:
                                    "Read receipts are not available for Notification Bot messages.",
                            })}
                        </p>
                    </Match>
                    <Match when={!enabled()}>
                        <p class="read-receipts-error" role="alert">
                            {$t({
                                defaultMessage: "Read receipts are disabled for this organization.",
                            })}
                        </p>
                    </Match>
                    <Match when={true}>
                        <Show when={receipts().error}>
                            {(error) => (
                                <div class="read-receipts-error" role="alert">
                                    <p class="read-receipts-error-title">
                                        {$t({defaultMessage: "Failed to load read receipts."})}
                                    </p>
                                    <Show when={error().detail}>
                                        {(detail) => (
                                            <p class="read-receipts-error-detail">{detail()}</p>
                                        )}
                                    </Show>
                                </div>
                            )}
                        </Show>
                        <Show
                            when={receipts().user_ids !== undefined}
                            fallback={
                                <Show when={receipts().error === undefined}>
                                    <div class="read-receipts-loading" role="status">
                                        <span class="read-receipts-spinner" aria-hidden="true" />
                                        <span class="read-receipts-visually-hidden">
                                            {$t({defaultMessage: "Loading…"})}
                                        </span>
                                    </div>
                                </Show>
                            }
                        >
                            <Show
                                when={users().length > 0}
                                fallback={
                                    <p class="read-receipts-info">
                                        {$t({defaultMessage: "No one has read this message yet."})}
                                    </p>
                                }
                            >
                                <p class="read-receipts-info">
                                    <ReadReceiptsInfo
                                        count={users().length}
                                        help_url={help_url()}
                                    />
                                </p>
                                <ul class="read-receipts-list">
                                    <For each={users()} keyed={(user) => user.user_id}>
                                        {(user) => (
                                            <li class="read-receipts-list-item">
                                                <button
                                                    type="button"
                                                    class="read-receipts-user"
                                                    data-user-id={user().user_id}
                                                    aria-haspopup="dialog"
                                                    aria-expanded={
                                                        card()?.user_id === user().user_id
                                                            ? "true"
                                                            : "false"
                                                    }
                                                    onClick={(event) => {
                                                        const anchor = event.currentTarget;
                                                        set_card((current) =>
                                                            current?.anchor === anchor
                                                                ? undefined
                                                                : {user_id: user().user_id, anchor},
                                                        );
                                                    }}
                                                >
                                                    <img
                                                        class="read-receipts-avatar"
                                                        src={user().avatar_url}
                                                        alt=""
                                                    />
                                                    <span class="read-receipts-name">
                                                        {user().full_name}
                                                    </span>
                                                </button>
                                            </li>
                                        )}
                                    </For>
                                </ul>
                            </Show>
                        </Show>
                    </Match>
                </Switch>
            </div>
            {/* Inside the dialog, so that the card is not inert
                under it. */}
            <Show when={card()} keyed>
                {(current) => (
                    <UserCard
                        user_id={current.user_id}
                        anchor={current.anchor}
                        placement="right-start"
                        on_close={() => {
                            set_card(undefined);
                        }}
                    />
                )}
            </Show>
        </dialog>
    );
}

// The feed's read receipts dialog, while it is open.
export function ReadReceiptsDialog(props: {message_actions: MessageActions}): JSX.Element {
    const {state} = use_app();
    const message = createMemo(() => {
        const message_id = props.message_actions.read_receipts();
        return message_id === undefined ? undefined : state.messages[message_id];
    });
    return (
        <Show when={message()?.id} keyed>
            {(_id) => (
                <Show when={message()}>
                    {(current) => (
                        <ReadReceiptsContent
                            message={current()}
                            message_actions={props.message_actions}
                        />
                    )}
                </Show>
            )}
        </Show>
    );
}
