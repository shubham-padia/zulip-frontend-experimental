// The pages for logging in: one column on the navy of the app's frame,
// with the organization's icon above the title.

import "../styles/sign_in_colors.css";
import "./login_card.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {RealmIcon, is_generated_realm_icon_url} from "../layout/realm_icon.tsx";

import type {LoginRealm} from "./login_api.ts";

export function LoginCard(props: {
    realm?: LoginRealm;
    title?: string;
    subtitle?: string | undefined;
    children: JSX.Element;
}): JSX.Element {
    return (
        <main class="login-page">
            <div class="login-card">
                <Show when={props.title}>
                    {(title) => (
                        <header class="login-card-header">
                            <Show when={props.realm?.icon_url}>
                                {(icon_url) => (
                                    <RealmIcon
                                        class="login-card-realm-icon"
                                        icon_url={icon_url()}
                                        uploaded={!is_generated_realm_icon_url(icon_url())}
                                        realm_name={props.realm?.name ?? ""}
                                    />
                                )}
                            </Show>
                            <h1 class="login-card-title">{title()}</h1>
                            <Show when={props.subtitle}>
                                {(subtitle) => <p class="login-card-subtitle">{subtitle()}</p>}
                            </Show>
                        </header>
                    )}
                </Show>
                {props.children}
            </div>
        </main>
    );
}

export function LoginErrors(props: {errors: readonly string[]}): JSX.Element {
    return (
        <Show when={props.errors.length > 0}>
            <p class="login-card-error" role="alert" dir="auto">
                {props.errors.join(" ")}
            </p>
        </Show>
    );
}

// While something loads, or in place of what failed to.
export function LoginStatus(props: {
    message: string;
    failed?: boolean;
    on_retry?: () => void;
}): JSX.Element {
    return (
        <div class="login-card-status">
            <p
                class={["login-card-status-message", {"login-card-error": props.failed === true}]}
                role={props.failed === true ? "alert" : "status"}
            >
                {props.message}
            </p>
            <Show when={props.on_retry}>
                {(on_retry) => (
                    <Button
                        variant="secondary"
                        onClick={() => {
                            on_retry()();
                        }}
                    >
                        {$t({defaultMessage: "Retry"})}
                    </Button>
                )}
            </Show>
        </div>
    );
}

export function BackToLogin(props: {on_back: () => void}): JSX.Element {
    return (
        <p class="login-card-footer">
            <button
                type="button"
                class="text-link login-card-link"
                onClick={() => {
                    props.on_back();
                }}
            >
                {$t({defaultMessage: "Back to login page"})}
            </button>
        </p>
    );
}

// Shows the organization's web-public channels, as the server's
// login.html offers where there are some.
export function SpectateLink(props: {on_spectate: () => void}): JSX.Element {
    return (
        <p class="login-card-footer">
            <button
                type="button"
                class="text-link login-card-link"
                onClick={() => {
                    props.on_spectate();
                }}
            >
                {$t({defaultMessage: "View without an account"})}
            </button>
        </p>
    );
}
