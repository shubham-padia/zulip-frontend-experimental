// What shows while nobody is logged in: as the server's /devlogin/
// page on a development server, and otherwise its /login/ page, with
// the password form and the organization's other methods.

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";

import {DevLogin} from "./dev_login.tsx";
import type {LoginOptions} from "./login_api.ts";
import {DeactivatedRealmError, fetch_login_options} from "./login_api.ts";
import {LoginCard, LoginStatus} from "./login_card.tsx";
import {LoginForm} from "./login_form.tsx";

type View = "dev_login" | "login";
type OptionsState = {kind: "loading"} | {kind: "loaded"; options: LoginOptions} | {kind: "failed"};

export function LoginPage(props: {on_login: () => void}): JSX.Element {
    const [options_state, set_options_state] = createSignal<OptionsState>({kind: "loading"});
    const [view, set_view] = createSignal<View>("login");
    const options = createMemo(() => {
        const state = options_state();
        return state.kind === "loaded" ? state.options : undefined;
    });

    async function load_options(): Promise<void> {
        set_options_state({kind: "loading"});
        try {
            const loaded = await fetch_login_options();
            set_view(loaded.dev_login ? "dev_login" : "login");
            set_options_state({kind: "loaded", options: loaded});
        } catch (error) {
            if (error instanceof DeactivatedRealmError) {
                window.location.assign(error.url);
                return;
            }
            set_options_state({kind: "failed"});
        }
    }

    onSettled(() => {
        void load_options();
    });

    return (
        <Switch>
            <Match when={options_state().kind === "loading"}>
                <LoginCard>
                    <LoginStatus message={$t({defaultMessage: "Loading…"})} />
                </LoginCard>
            </Match>
            <Match when={options_state().kind === "failed"}>
                <LoginCard>
                    <LoginStatus
                        message={$t({defaultMessage: "Could not reach the Zulip server."})}
                        failed={true}
                        on_retry={() => {
                            void load_options();
                        }}
                    />
                </LoginCard>
            </Match>
            <Match when={view() === "dev_login" && options()}>
                {(loaded) => (
                    <DevLogin
                        realm={loaded().realm}
                        on_login={props.on_login}
                        on_normal_login={() => {
                            set_view("login");
                        }}
                    />
                )}
            </Match>
            <Match when={options()}>
                {(loaded) => <LoginForm options={loaded()} on_login={props.on_login} />}
            </Match>
        </Switch>
    );
}
