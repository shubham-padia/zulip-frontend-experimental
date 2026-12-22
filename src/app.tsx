import "./app.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createSignal, onSettled} from "solid-js";

import {ApiError} from "./api/client.ts";
import {$t, browser_language, set_language} from "./i18n.ts";
import {AppLayout} from "./layout/app_layout.tsx";
import {DevLogin} from "./login/dev_login.tsx";
import {load_first_narrow} from "./message_feed/first_narrow.ts";
import {AppContext, type AppContextValue} from "./state/app_context.ts";
import {type Session, start_session} from "./state/session.ts";
import type {Account} from "./state/types.ts";
import {clear_account, load_account, save_account} from "./storage/account_storage.ts";

type SessionState =
    {kind: "loading"} | {kind: "ready"; context: AppContextValue} | {kind: "error"; error: unknown};

function is_unauthorized(error: unknown): boolean {
    return error instanceof ApiError && error.http_status === 401;
}

function session_error_message(error: unknown): string {
    // fetch() rejects with a TypeError when the network fails.
    if (error instanceof TypeError || (error instanceof ApiError && error.http_status >= 500)) {
        return $t({defaultMessage: "Could not reach the Zulip server."});
    }
    return $t({defaultMessage: "Could not load your Zulip organization."});
}

// Starts a session for the account, and shows the app once it is
// ready. on_end is called when the account can no longer be used,
// with the server page to go to instead of the login, if any.
function SessionView(props: {
    account: Account;
    on_end: (redirect_url?: string) => void;
}): JSX.Element {
    const [session_state, set_session_state] = createSignal<SessionState>({kind: "loading"});
    const ready_context = createMemo(() => {
        const state = session_state();
        return state.kind === "ready" ? state.context : undefined;
    });
    const session_error = createMemo(() => {
        const state = session_state();
        return state.kind === "error" ? {error: state.error} : undefined;
    });

    // The attempt in progress or running. A stopped attempt ignores
    // what its start_session call returns later.
    let current: {stopped: boolean; session: Session | undefined} | undefined;

    function stop_current(): void {
        if (current !== undefined) {
            current.stopped = true;
            current.session?.stop();
            current = undefined;
        }
    }

    async function start(): Promise<void> {
        stop_current();
        const attempt: {stopped: boolean; session: Session | undefined} = {
            stopped: false,
            session: undefined,
        };
        current = attempt;
        set_session_state({kind: "loading"});
        try {
            const session = await start_session(props.account, {
                on_end(reason) {
                    if (attempt.stopped) {
                        return;
                    }
                    const realm_url = attempt.session?.context.state.realm.realm_url;
                    if (reason === "realm_deactivated" && realm_url !== undefined) {
                        // As the web app, which reloads to the
                        // server's notice of the deactivation.
                        props.on_end(new URL("/accounts/deactivated/", realm_url).href);
                        return;
                    }
                    props.on_end();
                },
            });
            if (attempt.stopped) {
                session.stop();
                return;
            }
            attempt.session = session;
            void load_first_narrow(session.context);
            // Showing the app in the user's language from the start
            // spares a flash of English.
            await set_language(session.context.state.user_settings.default_language);
            if (attempt.stopped) {
                return;
            }
            set_session_state({kind: "ready", context: session.context});
        } catch (error) {
            if (attempt.stopped) {
                return;
            }
            if (is_unauthorized(error)) {
                props.on_end();
                return;
            }
            set_session_state({kind: "error", error});
        }
    }

    createEffect(
        () => ready_context()?.state.user_settings.default_language,
        (language) => {
            if (language !== undefined) {
                void set_language(language);
            }
        },
    );

    onSettled(() => {
        void start();
        return stop_current;
    });

    return (
        <Switch>
            <Match when={session_state().kind === "loading"}>
                <div class="app-status">
                    <p class="app-status-message" role="status">
                        {$t({defaultMessage: "Loading…"})}
                    </p>
                </div>
            </Match>
            <Match when={session_error()}>
                {(failure) => (
                    <div class="app-status">
                        <p class="app-status-message app-status-error" role="alert">
                            {session_error_message(failure().error)}
                        </p>
                        <div class="app-status-buttons">
                            <button
                                type="button"
                                class="app-status-button app-status-button-primary"
                                onClick={() => {
                                    void start();
                                }}
                            >
                                {$t({defaultMessage: "Try again"})}
                            </button>
                            <button
                                type="button"
                                class="app-status-button"
                                onClick={() => {
                                    props.on_end();
                                }}
                            >
                                {$t({defaultMessage: "Log out"})}
                            </button>
                        </div>
                    </div>
                )}
            </Match>
            {/* Keyed, since the context is given once to the
                provider and never changes for a session. */}
            <Match when={ready_context()} keyed>
                {(context) => (
                    <AppContext value={context}>
                        <AppLayout />
                    </AppContext>
                )}
            </Match>
        </Switch>
    );
}

export function App(): JSX.Element {
    const [account, set_account] = createSignal<Account | undefined>(load_account());
    return (
        <Show
            when={account()}
            keyed
            fallback={
                <DevLogin
                    on_login={(new_account) => {
                        save_account(new_account);
                        set_account(new_account);
                    }}
                />
            }
        >
            {(current_account) => (
                <SessionView
                    account={current_account}
                    on_end={(redirect_url) => {
                        clear_account();
                        if (redirect_url !== undefined) {
                            window.location.assign(redirect_url);
                            return;
                        }
                        void set_language(browser_language(navigator.languages));
                        set_account(undefined);
                    }}
                />
            )}
        </Show>
    );
}
