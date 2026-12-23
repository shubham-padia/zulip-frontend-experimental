// The About Zulip dialog, as zulip/zulip's about_zulip.hbs and
// about_zulip.ts (Apache-2.0), in the info overlay's look: the
// server's version, which the user can copy, and its API feature
// level.

import "./info_overlay.css";
import "./about_zulip.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {CopyButton} from "../controls/copy_button.tsx";
import {$t} from "../i18n.ts";
import {Dialog, DialogBody} from "../layout/dialog.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {$t_jsx} from "../t_jsx.tsx";

export function AboutZulipDialog(props: {on_close: () => void}): JSX.Element {
    const {state} = use_app();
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

    return (
        <Dialog
            class="about-zulip"
            title={$t({defaultMessage: "About Zulip"})}
            on_close={props.on_close}
        >
            <DialogBody class="about-zulip-body">
                <div class="about-zulip-server">
                    <strong>{$t({defaultMessage: "Zulip Server"})}</strong>
                    <div class="about-zulip-version">
                        <span>
                            {$t(
                                {defaultMessage: "Version {zulip_version}"},
                                {zulip_version: version()},
                            )}
                        </span>
                        <CopyButton text={version()} label={$t({defaultMessage: "Copy version"})} />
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
                                <CopyButton
                                    text={base()}
                                    label={$t({defaultMessage: "Copy version"})}
                                />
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
            </DialogBody>
        </Dialog>
    );
}
