// The About Zulip dialog, as zulip/zulip's about_zulip.hbs and
// about_zulip.ts (Apache-2.0), in the info overlay's look: the
// server's version, which the user can copy, and its API feature
// level.

import "./info_overlay.css";
import "./about_zulip.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onCleanup, onSettled} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import {CheckIcon, CopyIcon} from "../settings/sections/personal_list_icons.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";

// How long the copy button shows that it copied.
const COPIED_DURATION_MS = 1500;

function CopyVersionButton(props: {text: string}): JSX.Element {
    const [copied, set_copied] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(timer);
    });
    const label = (): string =>
        copied() ? $t({defaultMessage: "Copied!"}) : $t({defaultMessage: "Copy version"});
    return (
        <button
            type="button"
            class="about-zulip-copy"
            aria-label={label()}
            data-tooltip={label()}
            onClick={() => {
                void (async () => {
                    try {
                        await navigator.clipboard.writeText(props.text);
                    } catch {
                        // The browser refused; the version is on screen
                        // to select instead.
                        return;
                    }
                    set_copied(true);
                    clearTimeout(timer);
                    timer = setTimeout(() => {
                        set_copied(false);
                    }, COPIED_DURATION_MS);
                })();
            }}
        >
            <Show when={copied()} fallback={<CopyIcon class="about-zulip-copy-icon" />}>
                <CheckIcon class="about-zulip-copy-icon" />
            </Show>
        </button>
    );
}

export function AboutZulipDialog(props: {on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const version = (): string =>
        read_setting(state.settings_data, "zulip_version", z.string()) ?? "";
    const merge_base = (): string | undefined =>
        read_setting(state.settings_data, "zulip_merge_base", z.string());
    // As Zulip, a server whose merge base differs from its version
    // is a fork of Zulip.
    const fork_point = (): string | undefined => {
        const base = merge_base();
        return base !== undefined && base !== "" && base !== version() ? base : undefined;
    };
    let dialog: HTMLDialogElement | undefined;

    onSettled(() => {
        dialog?.showModal();
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="info-overlay about-zulip"
            aria-labelledby={title_id}
            onClose={props.on_close}
            onClick={(event) => {
                // A click on the backdrop, outside the dialog's box.
                if (event.target === event.currentTarget) {
                    dialog?.close();
                }
            }}
        >
            <div class="info-overlay-box">
                <div class="info-overlay-header">
                    <h2 id={title_id} class="about-zulip-title">
                        {$t({defaultMessage: "About Zulip"})}
                    </h2>
                    <button
                        type="button"
                        class="info-overlay-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        data-tooltip={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            dialog?.close();
                        }}
                    >
                        <CloseIcon class="info-overlay-close-icon" />
                    </button>
                </div>
                <div class="info-overlay-body about-zulip-body">
                    <div class="about-zulip-server">
                        <strong>{$t({defaultMessage: "Zulip Server"})}</strong>
                        <div class="about-zulip-version">
                            <span>
                                {$t(
                                    {defaultMessage: "Version {zulip_version}"},
                                    {zulip_version: version()},
                                )}
                            </span>
                            <CopyVersionButton text={version()} />
                        </div>
                        <Show when={fork_point()}>
                            {(base) => (
                                <div class="about-zulip-version about-zulip-merge-base">
                                    <span>
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "Forked from upstream at {zulip_merge_base}",
                                            },
                                            {zulip_merge_base: base()},
                                        )}
                                    </span>
                                    <CopyVersionButton text={base()} />
                                </div>
                            )}
                        </Show>
                        <div class="about-zulip-feature-level">
                            {$t(
                                {defaultMessage: "API feature level {feature_level}"},
                                {feature_level: state.realm.zulip_feature_level},
                            )}
                        </div>
                    </div>
                    <p>
                        {$t({
                            defaultMessage:
                                "Copyright 2012–2015 Dropbox, Inc., 2015–2021 Kandra Labs, Inc., and contributors.",
                        })}
                    </p>
                    <p>
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Zulip is <z-link>open-source software</z-link>, distributed under the Apache 2.0 license.",
                            },
                            {
                                "z-link": (chunks) => (
                                    <a
                                        href="https://github.com/zulip/zulip#readme"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {chunks}
                                    </a>
                                ),
                            },
                        )}
                    </p>
                </div>
            </div>
        </dialog>
    );
}
