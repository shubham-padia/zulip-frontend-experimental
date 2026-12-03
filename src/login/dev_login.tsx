import "./dev_login.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {RealmIcon, is_generated_realm_icon_url} from "../layout/realm_icon.tsx";
import type {Account} from "../state/types.ts";

import type {DevLoginErrorKind, DevUsers} from "./dev_login_api.ts";
import {dev_login_error_kind, fetch_dev_api_key, fetch_dev_users} from "./dev_login_api.ts";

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
                                <button
                                    type="button"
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
                                </button>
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
export function DevLogin(props: {on_login: (account: Account) => void}): JSX.Element {
    const [users_state, set_users_state] = createSignal<UsersState>({kind: "loading"});
    const [logging_in_email, set_logging_in_email] = createSignal<string>();
    const [login_error, set_login_error] = createSignal<string>();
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
            const users = await fetch_dev_users();
            set_users_state({kind: "loaded", users});
        } catch (error) {
            set_users_state({kind: "error", error_kind: dev_login_error_kind(error)});
        }
    }

    async function log_in(email: string): Promise<void> {
        set_logging_in_email(email);
        set_login_error(undefined);
        try {
            const account = await fetch_dev_api_key(email);
            props.on_login(account);
        } catch (error) {
            set_login_error(
                dev_login_error_kind(error) === "unreachable"
                    ? $t({defaultMessage: "Could not reach the Zulip server. Is it running?"})
                    : $t({defaultMessage: "Could not log in as {email}."}, {email}),
            );
        } finally {
            set_logging_in_email(undefined);
        }
    }

    onSettled(() => {
        void load_users();
    });

    return (
        <main class="dev-login">
            <div class="dev-login-card">
                <Switch>
                    <Match when={users_state().kind === "loading"}>
                        <p class="dev-login-status" role="status">
                            {$t({defaultMessage: "Loading users…"})}
                        </p>
                    </Match>
                    <Match when={users_error_kind()}>
                        {(error_kind) => (
                            <div class="dev-login-status">
                                <p class="dev-login-error" role="alert">
                                    {users_error_message(error_kind())}
                                </p>
                                <button
                                    type="button"
                                    class="dev-login-retry-button"
                                    onClick={() => {
                                        void load_users();
                                    }}
                                >
                                    {$t({defaultMessage: "Try again"})}
                                </button>
                            </div>
                        )}
                    </Match>
                    <Match when={loaded_users()}>
                        {(users) => (
                            <>
                                <header class="dev-login-header">
                                    <Show when={users().realm_icon}>
                                        {(icon) => (
                                            <RealmIcon
                                                class="dev-login-realm-icon"
                                                icon_url={icon()}
                                                uploaded={!is_generated_realm_icon_url(icon())}
                                                realm_name={users().realm_name ?? ""}
                                            />
                                        )}
                                    </Show>
                                    <h1 class="dev-login-title">
                                        {(() => {
                                            const realm_name = users().realm_name;
                                            return realm_name === undefined
                                                ? $t({defaultMessage: "Click on a user to log in."})
                                                : $t(
                                                      {
                                                          defaultMessage:
                                                              "Click on a user to log in to {realm_name}.",
                                                      },
                                                      {realm_name},
                                                  );
                                        })()}
                                    </h1>
                                </header>
                                <Show when={login_error()}>
                                    {(message) => (
                                        <p class="dev-login-error" role="alert">
                                            {message()}
                                        </p>
                                    )}
                                </Show>
                                <Show
                                    when={
                                        users().admin_emails.length > 0 ||
                                        users().user_emails.length > 0
                                    }
                                    fallback={
                                        <p class="dev-login-status">
                                            {$t({
                                                defaultMessage:
                                                    "This organization has no users to log in as.",
                                            })}
                                        </p>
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
            </div>
        </main>
    );
}
