import "./dev_login.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";

import type {DevLoginErrorKind, DevUsers} from "./dev_login_api.ts";
import {dev_log_in, dev_login_error_kind, fetch_dev_users} from "./dev_login_api.ts";
import type {LoginRealm} from "./login_api.ts";
import {LoginCard, LoginErrors, LoginStatus, SpectateLink} from "./login_card.tsx";

type UsersState =
    | {kind: "loading"}
    | {kind: "loaded"; users: DevUsers}
    | {kind: "error"; error_kind: DevLoginErrorKind};

function users_error_message(error_kind: DevLoginErrorKind): string {
    switch (error_kind) {
        case "unreachable":
            return $t({defaultMessage: "Could not reach the Zulip server. Is it running?"});
        case "dev_login_disabled":
            return $t({defaultMessage: "This Zulip server does not have dev login enabled."});
    }
    return $t({
        defaultMessage: "The Zulip server sent a response this app does not understand.",
    });
}

function UserGroup(props: {
    heading: string;
    emails: string[];
    logging_in_email: string | undefined;
    on_choose: (email: string) => void;
}): JSX.Element {
    return (
        <Show when={props.emails.length > 0}>
            <section class="dev-login-group">
                <h2 class="dev-login-group-heading">{props.heading}</h2>
                <ul class="dev-login-user-list">
                    <For each={props.emails}>
                        {(email) => (
                            <li>
                                <Button
                                    variant="secondary"
                                    class="dev-login-user-button"
                                    disabled={props.logging_in_email !== undefined}
                                    aria-busy={
                                        props.logging_in_email === email ? "true" : undefined
                                    }
                                    onClick={() => {
                                        props.on_choose(email);
                                    }}
                                >
                                    {email}
                                </Button>
                            </li>
                        )}
                    </For>
                </ul>
            </section>
        </Show>
    );
}

// The login screen for a Zulip development server: a list of its
// users, each a button that logs in as that user.
export function DevLogin(props: {
    realm: LoginRealm;
    on_login: () => void;
    on_normal_login: () => void;
    // Undefined where there is nothing to see without an account.
    on_spectate: (() => void) | undefined;
}): JSX.Element {
    const [users_state, set_users_state] = createSignal<UsersState>({kind: "loading"});
    const [logging_in_email, set_logging_in_email] = createSignal<string>();
    const [login_errors, set_login_errors] = createSignal<string[]>([]);
    const users_error_kind = createMemo(() => {
        const state = users_state();
        return state.kind === "error" ? state.error_kind : undefined;
    });
    const loaded_users = createMemo(() => {
        const state = users_state();
        return state.kind === "loaded" ? state.users : undefined;
    });

    async function load_users(): Promise<void> {
        set_users_state({kind: "loading"});
        try {
            const users = await fetch_dev_users(props.realm.url);
            set_users_state({kind: "loaded", users});
        } catch (error) {
            set_users_state({kind: "error", error_kind: dev_login_error_kind(error)});
        }
    }

    async function log_in(email: string): Promise<void> {
        set_logging_in_email(email);
        set_login_errors([]);
        try {
            await dev_log_in(email);
            props.on_login();
        } catch (error) {
            set_login_errors([
                dev_login_error_kind(error) === "unreachable"
                    ? $t({defaultMessage: "Could not reach the Zulip server. Is it running?"})
                    : $t({defaultMessage: "Could not log in as {email}."}, {email}),
            ]);
        } finally {
            set_logging_in_email(undefined);
        }
    }

    onSettled(() => {
        void load_users();
    });

    return (
        <LoginCard
            realm={props.realm}
            title={
                props.realm.name === undefined
                    ? $t({defaultMessage: "Click on a user to log in."})
                    : $t(
                          {defaultMessage: "Click on a user to log in to {realm_name}."},
                          {realm_name: props.realm.name},
                      )
            }
            footer={
                <>
                    <Show when={props.on_spectate}>
                        {(on_spectate) => (
                            <SpectateLink
                                on_spectate={() => {
                                    on_spectate()();
                                }}
                            />
                        )}
                    </Show>
                    <p class="login-card-footer">
                        <button
                            type="button"
                            class="text-link text-link-alone login-card-link"
                            onClick={() => {
                                props.on_normal_login();
                            }}
                        >
                            {$t({defaultMessage: "Go to the normal login page"})}
                        </button>
                    </p>
                </>
            }
        >
            <Switch>
                <Match when={users_state().kind === "loading"}>
                    <LoginStatus message={$t({defaultMessage: "Loading…"})} />
                </Match>
                <Match when={users_error_kind()}>
                    {(error_kind) => (
                        <LoginStatus
                            message={users_error_message(error_kind())}
                            failed={true}
                            on_retry={() => {
                                void load_users();
                            }}
                        />
                    )}
                </Match>
                <Match when={loaded_users()}>
                    {(users) => (
                        <>
                            <LoginErrors errors={login_errors()} />
                            <Show
                                when={
                                    users().admin_emails.length > 0 ||
                                    users().user_emails.length > 0
                                }
                                fallback={
                                    <LoginStatus
                                        message={$t({
                                            defaultMessage:
                                                "This organization has no users to log in as.",
                                        })}
                                    />
                                }
                            >
                                <UserGroup
                                    heading={$t({defaultMessage: "Administrators"})}
                                    emails={users().admin_emails}
                                    logging_in_email={logging_in_email()}
                                    on_choose={(email) => {
                                        void log_in(email);
                                    }}
                                />
                                <UserGroup
                                    heading={$t({defaultMessage: "Normal users"})}
                                    emails={users().user_emails}
                                    logging_in_email={logging_in_email()}
                                    on_choose={(email) => {
                                        void log_in(email);
                                    }}
                                />
                            </Show>
                        </>
                    )}
                </Match>
            </Switch>
        </LoginCard>
    );
}
