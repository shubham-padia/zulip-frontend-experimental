// What shows while nobody is logged in: as the server's /devlogin/
// page on a development server, and otherwise its /login/ page, with
// the password form and the organization's other methods.

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {DEACTIVATED_PAGE_PATH} from "../api/server_page.ts";
import {$t} from "../i18n.ts";
import {leave_for_page} from "../leave_page.ts";

import {CodeForm} from "./code_form.tsx";
import {DevLogin} from "./dev_login.tsx";
import type {CodeStep, LoginOptions} from "./login_api.ts";
import {DeactivatedRealmError, fetch_login_options} from "./login_api.ts";
import {LoginCard, LoginStatus} from "./login_card.tsx";
import {LoginForm} from "./login_form.tsx";
import {add_password_reset_entry, is_password_reset_entry} from "./password_reset_entry.ts";
import {PasswordResetForm} from "./password_reset_form.tsx";

type View =
    | {kind: "dev_login"}
    // errors is why the last attempt ended, if another view ended it.
    | {kind: "login"; errors: string[]}
    | {kind: "code"; step: CodeStep}
    | {kind: "password_reset"; email: string};
type OptionsState = {kind: "loading"} | {kind: "loaded"; options: LoginOptions} | {kind: "failed"};

export function LoginPage(props: {
    on_login: () => void;
    // Shows the app without logging in.
    on_spectate: () => void;
}): JSX.Element {
    const [options_state, set_options_state] = createSignal<OptionsState>({kind: "loading"});
    const [view, set_view] = createSignal<View>({kind: "login", errors: []});
    const options = createMemo(() => {
        const state = options_state();
        return state.kind === "loaded" ? state.options : undefined;
    });

    const login_view = createMemo(() => {
        const current = view();
        return current.kind === "login" ? current : undefined;
    });
    const code_view = createMemo(() => {
        const current = view();
        return current.kind === "code" ? current : undefined;
    });
    const password_reset_view = createMemo(() => {
        const current = view();
        return current.kind === "password_reset" ? current : undefined;
    });
    const show_login = (errors: string[]): void => {
        set_view({kind: "login", errors});
    };
    // What the user typed on the login page.
    let reset_email = "";
    // The page of the history entry that the browser went to.
    function follow_history(): void {
        if (is_password_reset_entry()) {
            set_view({kind: "password_reset", email: reset_email});
        } else if (untrack(view).kind === "password_reset") {
            show_login([]);
        }
    }

    async function load_options(): Promise<void> {
        set_options_state({kind: "loading"});
        try {
            const loaded = await fetch_login_options();
            set_view(loaded.dev_login ? {kind: "dev_login"} : {kind: "login", errors: []});
            // As after a reload.
            follow_history();
            set_options_state({kind: "loaded", options: loaded});
        } catch (error) {
            if (error instanceof DeactivatedRealmError) {
                // The notice opens the same view at the new URL.
                leave_for_page(`${DEACTIVATED_PAGE_PATH}${window.location.hash}`);
                return;
            }
            set_options_state({kind: "failed"});
        }
    }

    onSettled(() => {
        void load_options();
        window.addEventListener("popstate", follow_history);
        return () => {
            window.removeEventListener("popstate", follow_history);
        };
    });

    return (
        <Switch>
            <Match when={options_state().kind === "loading"}>
                <LoginCard footer={<LoginStatus message={$t({defaultMessage: "Loading…"})} />} />
            </Match>
            <Match when={options_state().kind === "failed"}>
                <LoginCard
                    footer={
                        <LoginStatus
                            message={$t({defaultMessage: "Could not reach the Zulip server."})}
                            failed={true}
                            on_retry={() => {
                                void load_options();
                            }}
                        />
                    }
                />
            </Match>
            <Match when={options()}>
                {(loaded) => (
                    <Switch>
                        <Match when={view().kind === "dev_login"}>
                            <DevLogin
                                realm={loaded().realm}
                                on_login={props.on_login}
                                on_spectate={
                                    loaded().spectator_access ? props.on_spectate : undefined
                                }
                                on_normal_login={() => {
                                    show_login([]);
                                }}
                            />
                        </Match>
                        <Match when={login_view()}>
                            {(login) => (
                                <LoginForm
                                    options={loaded()}
                                    initial_errors={login().errors}
                                    on_login={props.on_login}
                                    on_spectate={props.on_spectate}
                                    on_code_needed={(step) => {
                                        set_view({kind: "code", step});
                                    }}
                                    on_forgot_password={(username) => {
                                        reset_email = username;
                                        add_password_reset_entry();
                                        follow_history();
                                    }}
                                />
                            )}
                        </Match>
                        <Match when={code_view()}>
                            {(code) => (
                                <CodeForm
                                    realm={loaded().realm}
                                    step={code().step}
                                    on_login={props.on_login}
                                    on_step={(step) => {
                                        set_view({kind: "code", step});
                                    }}
                                    on_refused={show_login}
                                    on_back={() => {
                                        show_login([]);
                                    }}
                                />
                            )}
                        </Match>
                        <Match when={password_reset_view()}>
                            {(password_reset) => (
                                <PasswordResetForm
                                    realm={loaded().realm}
                                    initial_email={password_reset().email}
                                    on_back={() => {
                                        window.history.back();
                                    }}
                                />
                            )}
                        </Match>
                    </Switch>
                )}
            </Match>
        </Switch>
    );
}
