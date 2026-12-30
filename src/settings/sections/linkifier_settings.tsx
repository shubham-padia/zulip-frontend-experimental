// Organization settings: Linkifiers, as zulip/zulip's
// settings_linkifiers.ts and linkifier_settings_admin.hbs
// (Apache-2.0). Administrators add, edit, delete and reorder them;
// everyone else sees the list.

import "./org_lists.css";
import "./linkifier_settings.css";
import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";

import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {$t} from "../../i18n.ts";
import {ChevronRightIcon, EditLineIcon, Link2Icon, LinkIcon, TrashIcon} from "../../icons.tsx";
import {PopoverMenuItem} from "../../popovers/popover.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {Linkifier} from "../../state/types.ts";
import {
    delete_linkifier,
    linkifier_examples_feature_level,
    linkify_example,
    reorder_linkifiers,
} from "../api/linkifiers.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsListIntro, tag_marker} from "../controls/settings_list.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {RichRowCell, RichRowSign, RowMenuButton} from "../rich_rows.tsx";
import {
    SaveStatusIndicator,
    create_save_status,
    order_failure,
    save_failure,
} from "../save_status.tsx";
import {FailureBanner, SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {LinkifierDialog, linkifier_help_path} from "./linkifier_dialog.tsx";
import {HelpCenterText} from "./org_list_parts.tsx";
import {AdminOnlyBanner} from "./realm_section_shared.tsx";

function matches_filter(linkifier: Linkifier, query: string): boolean {
    return [
        linkifier.pattern,
        linkifier.url_template,
        linkifier.example_input ?? "",
        linkifier.reverse_template ?? "",
    ].some((value) => value.toLowerCase().includes(query));
}

function LinkifierExample(props: {linkifier: Linkifier}): JSX.Element {
    const parts = createMemo(() =>
        linkify_example(
            props.linkifier.example_input ?? "",
            props.linkifier.pattern,
            props.linkifier.url_template,
        ),
    );
    return (
        <span class="linkifier-example">
            <For each={parts()}>
                {(part) => (
                    <Show when={part.url} fallback={part.text}>
                        {(url) => (
                            <a
                                class="linkifier-example-link"
                                href={url()}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {part.text}
                            </a>
                        )}
                    </Show>
                )}
            </For>
        </span>
    );
}

function LinkifierPattern(props: {linkifier: Linkifier}): JSX.Element {
    return (
        <span class="org-list-monospace linkifier-pattern rich-row-code">
            {props.linkifier.pattern}
        </span>
    );
}

// A URL that wraps after its slashes rather than inside a word.
function BreakableUrl(props: {url: string}): JSX.Element {
    return (
        <For each={props.url.split(/(?<=[^/]\/)(?=[^/])/)}>
            {(part) => (
                <>
                    {part}
                    <wbr />
                </>
            )}
        </For>
    );
}

type DialogState =
    {kind: "add"} | {kind: "edit"; linkifier: Linkifier} | {kind: "delete"; linkifier: Linkifier};

export function LinkifierSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    const order_status = create_save_status();
    const [added, set_added] = createSignal(false);
    const is_admin = (): boolean => is_organization_admin(state);
    const has_examples = (): boolean =>
        state.realm.zulip_feature_level >= linkifier_examples_feature_level;
    const query = (): string => filter().trim().toLowerCase();

    const reorder = create_row_reorder({
        ids: () => state.realm_linkifiers.map((linkifier) => linkifier.id),
        async on_reorder(ids) {
            set_added(false);
            return order_status.run(async () => {
                await reorder_linkifiers(account, ids);
            }, order_failure);
        },
    });

    const rows = createMemo(() => {
        const by_id = new Map(state.realm_linkifiers.map((linkifier) => [linkifier.id, linkifier]));
        return reorder
            .order()
            .flatMap((id) => {
                const linkifier = by_id.get(id);
                return linkifier === undefined ? [] : [linkifier];
            })
            .filter((linkifier) => matches_filter(linkifier, query()));
    });
    // As the web app, rows move only while the whole list shows.
    const can_drag = (): boolean => is_admin() && query() === "";

    const converts_text = (): string => $t({defaultMessage: "Pasted URLs become this text"});
    const columns = createMemo(() => [
        {label: $t({defaultMessage: "Linkifier"})},
        ...(has_examples() ? [{label: $t({defaultMessage: "Convert"})}] : []),
        ...(is_admin() ? [{label: $t({defaultMessage: "Actions"})}] : []),
    ]);

    return (
        <div class="linkifier-settings">
            <AdminOnlyBanner />
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Configure regular expression patterns that will be used to automatically transform any matching text in Zulip messages and topics into links.",
                })}
            </SettingsListIntro>
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Linkifiers make it easy to refer to issues or tickets in third party issue trackers, like GitHub, Salesforce, Zendesk, and others.",
                })}
            </SettingsListIntro>
            <SettingsListIntro>
                <HelpCenterText
                    path={linkifier_help_path}
                    text={$t(
                        {
                            defaultMessage:
                                "For more examples, see the <z-link>help center documentation</z-link> on adding linkifiers.",
                        },
                        {"z-link": tag_marker},
                    )}
                />
            </SettingsListIntro>
            <SettingsListHeader title={$t({defaultMessage: "Linkifiers"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter linkifiers"})}
                />
                <Show
                    when={added()}
                    fallback={<SaveStatusIndicator has_banner status={order_status.status()} />}
                >
                    <span class="settings-save-status settings-save-status-saved" role="status">
                        {$t({defaultMessage: "Custom linkifier added!"})}
                    </span>
                </Show>
                <Show when={is_admin()}>
                    <SettingsAddButton
                        text={$t({defaultMessage: "Add linkifier"})}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    />
                </Show>
            </SettingsListHeader>
            <FailureBanner message={save_failure(order_status.status())} />
            <SettingsTable
                label={$t({defaultMessage: "Linkifiers"})}
                columns={columns()}
                rich_rows
                has_rows={rows().length > 0}
                empty_message={
                    state.realm_linkifiers.length > 0
                        ? $t({defaultMessage: "No linkifiers match your current filter."})
                        : $t({defaultMessage: "No linkifiers configured."})
                }
            >
                <For each={rows()} keyed={(linkifier) => linkifier.id}>
                    {(linkifier) => {
                        const name_id = createUniqueId();
                        return (
                            <tr
                                class="settings-table-row linkifier-row"
                                data-linkifier-id={linkifier().id}
                                {...(can_drag() ? reorder.row_props(linkifier().id) : {})}
                            >
                                <RichRowCell
                                    sign={
                                        <>
                                            <Show when={can_drag()}>
                                                <reorder.Handle
                                                    id={linkifier().id}
                                                    label={$t(
                                                        {defaultMessage: "Move {name}"},
                                                        {name: linkifier().pattern},
                                                    )}
                                                />
                                            </Show>
                                            <RichRowSign icon={LinkIcon} />
                                        </>
                                    }
                                    name_id={name_id}
                                    name={
                                        <Show
                                            when={linkifier().example_input}
                                            fallback={<LinkifierPattern linkifier={linkifier()} />}
                                        >
                                            <LinkifierExample linkifier={linkifier()} />
                                        </Show>
                                    }
                                    detail={
                                        <span class="linkifier-detail">
                                            <Show when={linkifier().example_input}>
                                                <LinkifierPattern linkifier={linkifier()} />
                                            </Show>
                                            <span class="linkifier-target">
                                                <Show when={linkifier().example_input}>
                                                    <ChevronRightIcon class="linkifier-detail-icon" />
                                                </Show>
                                                <span class="org-list-monospace linkifier-url">
                                                    <BreakableUrl url={linkifier().url_template} />
                                                </span>
                                            </span>
                                        </span>
                                    }
                                />
                                <Show when={has_examples()}>
                                    <td class="settings-table-cell settings-table-cell-wide-only">
                                        <Show when={(linkifier().reverse_template ?? "") !== ""}>
                                            <span
                                                class="linkifier-converts"
                                                role="img"
                                                aria-label={converts_text()}
                                                data-tooltip={converts_text()}
                                            >
                                                <Link2Icon class="linkifier-converts-icon" />
                                            </span>
                                        </Show>
                                    </td>
                                </Show>
                                <Show when={is_admin()}>
                                    <td class="settings-table-cell settings-table-actions-cell">
                                        <RowMenuButton
                                            subject_id={name_id}
                                            menu_label={$t({defaultMessage: "Linkifier actions"})}
                                        >
                                            <PopoverMenuItem
                                                icon={EditLineIcon}
                                                label={$t({defaultMessage: "Edit"})}
                                                on_click={() => {
                                                    set_dialog({
                                                        kind: "edit",
                                                        linkifier: linkifier(),
                                                    });
                                                }}
                                            />
                                            <PopoverMenuItem
                                                icon={TrashIcon}
                                                label={$t({defaultMessage: "Delete"})}
                                                danger
                                                on_click={() => {
                                                    set_dialog({
                                                        kind: "delete",
                                                        linkifier: linkifier(),
                                                    });
                                                }}
                                            />
                                        </RowMenuButton>
                                    </td>
                                </Show>
                            </tr>
                        );
                    }}
                </For>
            </SettingsTable>
            <Switch>
                <Match when={dialog()?.kind === "add"}>
                    <LinkifierDialog
                        on_added={() => {
                            set_added(true);
                        }}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "edit" ? current.linkifier : undefined;
                    })()}
                >
                    {(linkifier) => (
                        <LinkifierDialog
                            linkifier={linkifier()}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        />
                    )}
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "delete" ? current.linkifier : undefined;
                    })()}
                >
                    {(linkifier) => (
                        <SettingsDialog
                            title={$t({defaultMessage: "Delete linkifier?"})}
                            submit_label={$t({defaultMessage: "Confirm"})}
                            submit_variant="danger"
                            on_submit={async () => {
                                await delete_linkifier(account, linkifier().id);
                            }}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        >
                            <p class="org-list-dialog-text">
                                {$t({defaultMessage: "This action cannot be undone."})}
                            </p>
                        </SettingsDialog>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
