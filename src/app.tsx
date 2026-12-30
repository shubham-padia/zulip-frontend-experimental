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
    untrack,
} from "solid-js";

import {log_out, open_session_channel} from "./api/browser_session.ts";
import {ApiError} from "./api/client.ts";
import {DEACTIVATED_PAGE_PATH, SERVER_PAGE_PATH} from "./api/server_page.ts";
import {Button} from "./controls/button.tsx";
import {$t, set_language} from "./i18n.ts";
import type {IconComponent} from "./icons.tsx";
import {CircleAlertIcon, UnplugIcon} from "./icons.tsx";
import {AppLayout} from "./layout/app_layout.tsx";
import {leave_for_page, reload_page} from "./leave_page.ts";
import {LoadingScreen} from "./loading_screen.tsx";
import {LoginPage} from "./login/login_page.tsx";
import {load_first_narrow} from "./message_feed/first_narrow.ts";
import {open_welcome_conversation} from "./onboarding/welcome_conversation.ts";
import {AppContext, type AppContextValue} from "./state/app_context.ts";
import {take_early_register} from "./state/early_register.ts";
import {is_transient_error, wait_to_retry} from "./state/retry.ts";
import {type Session, start_session} from "./state/session.ts";
import {request_login_page, take_login_page_request} from "./storage/login_page_storage.ts";
import {signed_out_language} from "./storage/spectator_settings_storage.ts";
import {clear_stored_api_key} from "./storage/stored_api_key.ts";
import {CenteredPageButtons} from "./views/centered_page.tsx";
import {ErrorPage} from "./views/error_page.tsx";

type SessionState =
    | {kind: "loading"}
    | {kind: "ready"; context: AppContextValue}
    // Loading the app or logging out failed. message says so, and
    // retry tries it again.
    | {kind: "error"; message: ErrorMessage; retry: () => Promise<void>};

type ErrorMessage = {icon: IconComponent; title: string; description?: string};

type Attempt = {
    stopped: boolean;
    session: Session | undefined;
    // Aborted to end the wait for the next attempt.
    wait: AbortController;
};

function new_attempt(): Attempt {
    return {stopped: false, session: undefined, wait: new AbortController()};
}

function is_unauthorized(error: unknown): boolean {
    return error instanceof ApiError && error.http_status === 401;
}

function session_error_message(error: unknown): ErrorMessage {
    if (error instanceof ApiError && error.http_status >= 500) {
        // As zulip/zulip's web/html/5xx.html.
        return {
            icon: UnplugIcon,
            title: $t({defaultMessage: "Internal server error"}),
            description: $t({
                defaultMessage:
                    "Something went wrong. Sorry about that! Zulip will load automatically once it is working again.",
            }),
        };
    }
    // fetch() rejects with a TypeError when the network fails.
    const is_network_error = error instanceof TypeError;
    return {
        icon: is_network_error ? UnplugIcon : CircleAlertIcon,
        title: is_network_error
            ? $t({defaultMessage: "Could not reach the Zulip server."})
            : $t({defaultMessage: "Could not load your Zulip organization."}),
        ...(is_transient_error(error) && {
            description: $t({
                defaultMessage: "Zulip will load automatically once it is working again.",
            }),
        }),
    };
}

// Starts a session for the user this browser is signed in as, and
// shows the app once it is ready. on_signed_out is called when nobody
// is signed in, and on_session_ended when the user's session ended,
// after on_logged_out if the user logged out here.
function SessionView(props: {
    // Whether to show what anyone may see if nobody is signed in,
    // rather than the login page.
    may_spectate: boolean;
    on_signed_out: () => void;
    on_logged_out: () => void;
    on_session_ended: () => void;
}): JSX.Element {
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
    let current: Attempt | undefined;

    function stop_current(): void {
        if (current !== undefined) {
            current.stopped = true;
            current.wait.abort();
            void current.session?.stop();
            current = undefined;
        }
    }

    // failures counts the attempts just before that failed for a while.
    async function start(may_spectate: boolean, failures = 0): Promise<void> {
        stop_current();
        const attempt = new_attempt();
        current = attempt;
        if (failures === 0) {
            set_session_state({kind: "loading"});
        }
        try {
            const {account, response} = await take_early_register();
            if (attempt.stopped) {
                return;
            }
            const session = await start_session(
                account,
                {
                    may_spectate,
                    on_end(reason) {
                        if (attempt.stopped) {
                            return;
                        }
                        const realm_url = attempt.session?.context.state.realm.realm_url;
                        if (reason === "realm_deactivated" && realm_url !== undefined) {
                            // As the web app, which reloads to the
                            // server's notice of the deactivation.
                            leave_for_page(new URL(DEACTIVATED_PAGE_PATH, realm_url).href);
                            return;
                        }
                        if (reason === "log_in") {
                            stop_current();
                            props.on_signed_out();
                            return;
                        }
                        if (reason === "log_out") {
                            void end_session();
                            return;
                        }
                        stop_current();
                        set_session_state({kind: "loading"});
                        props.on_session_ended();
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
            void open_welcome_conversation(session.context, session.terms_accepted);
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
                leave_for_page(DEACTIVATED_PAGE_PATH);
                return;
            }
            if (error instanceof ApiError && error.http_status === 404) {
                // There is no organization at this address. The server
                // has a page that says so, or a landing page.
                leave_for_page(SERVER_PAGE_PATH);
                return;
            }
            set_session_state({
                kind: "error",
                message: session_error_message(error),
                retry: async () => start(may_spectate),
            });
            if (is_transient_error(error)) {
                await wait_to_retry(error, failures, attempt.wait.signal);
                if (!attempt.stopped) {
                    await start(may_spectate, failures + 1);
                }
            }
        }
    }

    // Logs out. The login page shows only once the server's session
    // has ended, since until then a reload would show the app again.
    async function end_session(): Promise<void> {
        const session = current?.session;
        stop_current();
        const attempt = new_attempt();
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
                    message: {
                        icon: CircleAlertIcon,
                        title: $t({
                            defaultMessage: "Could not log out. You may still be logged in.",
                        }),
                    },
                    retry: end_session,
                });
            }
            return;
        }
        props.on_logged_out();
        if (!attempt.stopped) {
            props.on_session_ended();
        }
    }

    createEffect(
        () => {
            const context = ready_context();
            return context === undefined ? undefined : context.state.user_settings.default_language;
        },
        (language) => {
            if (language !== undefined) {
                void set_language(language);
            }
        },
    );

    onSettled(() => {
        void start(untrack(() => props.may_spectate));
        return stop_current;
    });

    return (
        <Switch>
            <Match when={session_state().kind === "loading"}>
                <LoadingScreen />
            </Match>
            <Match when={session_error()}>
                {(failure) => (
                    <div class="app-status">
                        <ErrorPage
                            is_alert
                            icon={failure().message.icon}
                            title={failure().message.title}
                            title_is_heading
                            description={failure().message.description}
                        >
                            <CenteredPageButtons>
                                <Button
                                    variant="primary"
                                    onClick={() => {
                                        void failure().retry();
                                    }}
                                >
                                    {$t({defaultMessage: "Retry"})}
                                </Button>
                                <Button
                                    variant="secondary"
                                    onClick={() => {
                                        void end_session();
                                    }}
                                >
                                    {$t({defaultMessage: "Log out"})}
                                </Button>
                            </CenteredPageButtons>
                        </ErrorPage>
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

type View = {signed_out: boolean; may_spectate: boolean};

// As the web app, loads the page anew once a user's session has ended,
// so that nothing of it, such as an open picture or dialog, is left for
// whoever uses the browser next.
function leave_session(): void {
    request_login_page();
    reload_page();
}

export function App(): JSX.Element {
    // Each new value starts the view afresh. Whether the browser is
    // signed in shows only by trying, since scripts cannot see the
    // session's cookie.
    const [view, set_view] = createSignal<View>({
        signed_out: false,
        // As the web app, a user who logged out, here or in another tab,
        // finds the login page rather than what anyone may see.
        may_spectate: !take_login_page_request(),
    });
    const start_afresh = (): void => {
        set_view({signed_out: false, may_spectate: true});
    };
    const session_channel = open_session_channel(leave_session);
    onCleanup(() => {
        session_channel.close();
    });
    clear_stored_api_key();
    return (
        <Show when={view()} keyed>
            {(shown) => (
                <Show
                    when={shown.signed_out}
                    fallback={
                        <SessionView
                            may_spectate={shown.may_spectate}
                            on_logged_out={() => {
                                session_channel.announce();
                            }}
                            on_session_ended={leave_session}
                            on_signed_out={() => {
                                void set_language(signed_out_language());
                                set_view({signed_out: true, may_spectate: false});
                            }}
                        />
                    }
                >
                    <LoginPage
                        on_login={() => {
                            session_channel.announce();
                            start_afresh();
                        }}
                        on_spectate={start_afresh}
                    />
                </Show>
            )}
        </Show>
    );
}
