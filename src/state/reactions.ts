// Adds and removes reactions, as the web app's reactions.ts
// (Apache-2.0).

import {ApiError} from "../api/client.ts";
import {update_reaction} from "../api/messages.ts";

import type {ActionContext} from "./action_types.ts";
import {apply_events} from "./events.ts";
import {send_reaction_request} from "./reaction_request.ts";
import type {AppActions, Reaction} from "./types.ts";

function same_reaction(a: Omit<Reaction, "user_id">, b: Omit<Reaction, "user_id">): boolean {
    return a.reaction_type === b.reaction_type && a.emoji_code === b.emoji_code;
}

export function create_reactions(context: ActionContext): Pick<AppActions, "toggle_reaction"> {
    const {account, state, update, signal} = context;

    const pending_reactions = new Set<string>();

    return {
        async toggle_reaction(message_id, reaction) {
            const message = state.messages[message_id];
            const request_id = [message_id, reaction.reaction_type, reaction.emoji_code].join(",");
            if (
                message === undefined ||
                message.is_local_echo ||
                pending_reactions.has(request_id)
            ) {
                return;
            }
            const user_id = state.current_user_id;
            const has_reacted = message.reactions.some(
                (existing) => existing.user_id === user_id && same_reaction(existing, reaction),
            );
            const op = has_reacted ? "remove" : "add";
            const apply = (event_op: "add" | "remove"): void => {
                update((draft) => {
                    apply_events(draft, [
                        {id: -1, type: "reaction", op: event_op, message_id, user_id, ...reaction},
                    ]);
                });
            };
            pending_reactions.add(request_id);
            apply(op);
            try {
                await send_reaction_request(async () => {
                    await update_reaction({account, op, message_id, ...reaction, signal});
                }, signal);
            } catch (error) {
                // The server already had what the user wanted, or
                // the client stopped, which leaves nothing to undo.
                const already_done =
                    signal.aborted ||
                    (error instanceof ApiError &&
                        ["REACTION_ALREADY_EXISTS", "REACTION_DOES_NOT_EXIST"].includes(
                            error.code,
                        ));
                if (!already_done) {
                    apply(op === "add" ? "remove" : "add");
                    throw error;
                }
            } finally {
                pending_reactions.delete(request_id);
            }
        },
    };
}
