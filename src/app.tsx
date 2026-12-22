import "./app.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    onCleanup,
    onSettled,
} from "solid-js";

import {log_out, open_session_channel} from "./api/browser_session.ts";
import {ApiError} from "./api/client.ts";
import {$t, browser_language, set_language} from "./i18n.ts";
import {AppLayout} from "./layout/app_layout.tsx";
import {LoginPage} from "./login/login_page.tsx";
import {load_first_narrow} from "./message_feed/first_narrow.ts";
import {open_welcome_conversation} from "./onboarding/welcome_conversation.ts";
import {AppContext, type AppContextValue} from "./state/app_context.ts";
import {take_early_register} from "./state/early_register.ts";
import {type Session, start_session} from "./state/session.ts";
import {clear_stored_api_key} from "./storage/stored_api_key.ts";

type SessionState =
    | {kind: "loading"}
    | {kind: "ready"; context: AppContextValue}
    // Loading the app or logging out failed. message says so, and
    // retry tries it again.
    | {kind: "error"; message: string; retry: () => Promise<void>};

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

// Starts a session for the user this browser is signed in as, and
// shows the app once it is ready. on_signed_out is called when nobody
// is signed in, and before it, on_logged_out if the user logged out
// here.
function SessionView(props: {on_signed_out: () => void; on_logged_out: () => void}): JSX.Element {
    const [session_state, set_session_state] = createSignal<SessionState>({kind: "loading"});
    const ready_context = createMemo(() => {
        const state = session_state();
        return state.kind === "ready" ? state.context : undefined;
    });
    const session_error = createMemo(() => {
        const state = session_state();
        return state.kind === "error" ? state : undefined;
    });

    // The attempt in progress or running. A stopped attempt ignores
    // what its start_session call returns later.
    let current: {stopped: boolean; session: Session | undefined} | undefined;

    function stop_current(): void {
        if (current !== undefined) {
            current.stopped = true;
            void current.session?.stop();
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
            const {account, response} = await take_early_register();
            if (attempt.stopped) {
                return;
            }
            const session = await start_session(
                account,
                {
                    on_end(reason) {
                        if (attempt.stopped) {
                            return;
                        }
                        const realm_url = attempt.session?.context.state.realm.realm_url;
                        if (reason === "realm_deactivated" && realm_url !== undefined) {
                            // As the web app, which reloads to the
                            // server's notice of the deactivation.
                            window.location.assign(
                                new URL("/accounts/deactivated/", realm_url).href,
                            );
                            return;
                        }
                        void (reason === "log_out" ? end_session() : start());
                    },
                },
                response,
            );
            if (attempt.stopped) {
                void session.stop();
                return;
            }
            attempt.session = session;
            // It changes the view before it waits for anything.
            void open_welcome_conversation(session.context);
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
                props.on_signed_out();
                return;
            }
            if (error instanceof ApiError && error.code === "REALM_DEACTIVATED") {
                window.location.assign("/accounts/deactivated/");
                return;
            }
            set_session_state({
                kind: "error",
                message: session_error_message(error),
                retry: start,
            });
        }
    }

    // Logs out. The login page shows only once the server's session
    // has ended, since until then a reload would show the app again.
    async function end_session(): Promise<void> {
        const session = current?.session;
        stop_current();
        const attempt = {stopped: false, session: undefined};
        current = attempt;
        set_session_state({kind: "loading"});
        try {
            // The server needs the session to delete the event queue.
            await session?.stop();
            await log_out();
        } catch {
            if (!attempt.stopped) {
                set_session_state({
                    kind: "error",
                    message: $t({
                        defaultMessage: "Could not log out. You may still be logged in.",
                    }),
                    retry: end_session,
                });
            }
            return;
        }
        props.on_logged_out();
        if (!attempt.stopped) {
            props.on_signed_out();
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
                            {failure().message}
                        </p>
                        <div class="app-status-buttons">
                            <button
                                type="button"
                                class="app-status-button app-status-button-primary"
                                onClick={() => {
                                    void failure().retry();
                                }}
                            >
                                {$t({defaultMessage: "Try again"})}
                            </button>
                            <button
                                type="button"
                                class="app-status-button"
                                onClick={() => {
                                    void end_session();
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
    // Each new value starts the view afresh. Whether the browser is
    // signed in shows only by trying, since scripts cannot see the
    // session's cookie.
    const [view, set_view] = createSignal<{signed_out: boolean}>({signed_out: false});
    const start_afresh = (): void => {
        set_view({signed_out: false});
    };
    const session_channel = open_session_channel(start_afresh);
    onCleanup(() => {
        session_channel.close();
    });
    clear_stored_api_key();
    return (
        <Show when={view()} keyed>
            {({signed_out}) => (
                <Show
                    when={signed_out}
                    fallback={
                        <SessionView
                            on_logged_out={() => {
                                session_channel.announce();
                            }}
                            on_signed_out={() => {
                                void set_language(browser_language(navigator.languages));
                                set_view({signed_out: true});
                            }}
                        />
                    }
                >
                    <LoginPage
                        on_login={() => {
                            session_channel.announce();
                            start_afresh();
                        }}
                    />
                </Show>
            )}
        </Show>
    );
}
