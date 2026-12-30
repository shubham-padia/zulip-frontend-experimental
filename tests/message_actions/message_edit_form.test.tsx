import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {quote_messages} from "../../src/compose/compose_reply.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {plain_text_local_echo} from "../../src/markdown/local_echo.ts";
import {
    edit_seconds_left,
    get_edit_time_limit_tooltip,
    timer_text,
} from "../../src/message_actions/message_edit_timer.ts";
import {message_edits} from "../../src/message_actions/message_edits.ts";
import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import {echo_edit, end_pending_edit} from "../../src/state/messages.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {request_url, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {
    clean_up_feed_environment,
    control,
    make_state,
    narrow,
    press,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import {chip_texts, field_with_files, problem_texts} from "../fixtures/message_files.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    setup_feed_environment();
    // jsdom has no execCommand, so insertions take the fallback.
    Object.defineProperty(document, "execCommand", {
        value: vi.fn(() => false),
        configurable: true,
    });
});
afterEach(() => {
    vi.useRealTimers();
    clean_up_feed_environment();
});

async function open_editor(
    change_state?: (state: AppState) => void,
): Promise<{app: RenderedApp; field: HTMLTextAreaElement}> {
    const state = make_state();
    change_state?.(state);
    const app = render_with_app(
        () => (
            <>
                <MessageFeed narrow={narrow} />
                <ComposeBox narrow={narrow} />
            </>
        ),
        {state},
    );
    await settle();
    control(app, 2, "edit").click();
    await settle();
    const field = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
    return {app, field};
}

function type(field: HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.setSelectionRange(text.length, text.length);
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function options(): string[] {
    return [...document.querySelectorAll('.message-edit-form [role="option"]')].map(
        (option) => option.textContent ?? "",
    );
}

describe("on a slow connection, while the user writes elsewhere", () => {
    // Another field, such as the compose box, that the user goes to.
    function go_elsewhere(app: RenderedApp): HTMLInputElement {
        const elsewhere = document.createElement("input");
        app.container.append(elsewhere);
        elsewhere.focus();
        return elsewhere;
    }

    it("does not take the focus once the message has loaded", async () => {
        const loaded = Promise.withResolvers<string>();
        const app = render_with_app(() => <MessageFeed narrow={narrow} />, {
            state: make_state(),
            actions: {get_raw_content: async () => loaded.promise},
        });
        await settle();
        control(app, 2, "edit").click();
        await settle();
        const field = row(app, 2).querySelector(".message-edit-textarea");
        expect(document.activeElement).toBe(field);
        const elsewhere = go_elsewhere(app);
        loaded.resolve("Raw");
        await settle();
        expect(field).toHaveProperty("value", "Raw");
        expect(document.activeElement).toBe(elsewhere);
        app.dispose();
    });

    it("does not take the focus once the edit is saved", async () => {
        const saved = Promise.withResolvers<[]>();
        const app = render_with_app(() => <MessageFeed narrow={narrow} />, {
            state: make_state(),
            actions: {edit_message: async () => saved.promise},
        });
        await settle();
        control(app, 2, "edit").click();
        await settle();
        type(row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!, "Edited");
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.click();
        await settle();
        const elsewhere = go_elsewhere(app);
        saved.resolve([]);
        await settle();
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(document.activeElement).toBe(elsewhere);
        app.dispose();
    });
});

describe("quoting while editing", () => {
    it("quotes into the field that the user wrote in last, until its form closes", async () => {
        const {app, field} = await open_editor();
        const compose = compose_controller(app.state);
        const quote = async (): Promise<void> => {
            await quote_messages({
                messages: [app.state.messages[1]!],
                state: app.state,
                compose,
                async get_raw_contents() {
                    await Promise.resolve();
                    return new Map([[1, "Quoted"]]);
                },
            });
            flush();
        };
        field.focus();
        type(field, "As they said");
        field.blur();
        // Alt+P toggles its preview then too.
        press("p", {altKey: true, code: "KeyP"});
        expect(field.hidden).toBe(true);
        await quote();
        expect(field.hidden).toBe(false);
        expect(field.value).toMatch(/^As they said\n\n@_\*\*.*\n```quote\nQuoted\n```\n\n$/);
        expect(compose.is_open()).toBe(false);

        field.focus();
        press("Escape", {}, field);
        expect(compose.last_editor()).toBeUndefined();
        app.dispose();
    });
});

describe("the edit form's warnings", () => {
    function banner_texts(app: RenderedApp): (string | undefined)[] {
        return [...row(app, 2).querySelectorAll(".compose-banner-text")].map((text) =>
            text.textContent?.trim(),
        );
    }

    function save_button(app: RenderedApp): HTMLButtonElement {
        return row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!;
    }

    it("tells who will not see the edit, and can subscribe them", async () => {
        const {app, field} = await open_editor((state) => {
            state.channel_subscribers[9] = {status: "loaded", subscribed: {11: true}};
            state.realm.realm_can_add_subscribers_group = 14;
        });
        expect(banner_texts(app)).toEqual([]);
        type(field, "Hi @**King Hamlet**");
        expect(banner_texts(app)).toEqual([
            "King Hamlet is not subscribed to this channel. They will not be notified unless you subscribe them.",
        ]);
        const buttons = row(app, 2).querySelectorAll<HTMLButtonElement>(
            ":scope .compose-banner button",
        );
        buttons[0]!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["subscribe_users_to_channel", 9, [8]]);
        buttons[1]!.click();
        flush();
        expect(banner_texts(app)).toEqual([]);
        app.dispose();
    });

    it("does not warn about what the message already had", async () => {
        const {app, field: first_field} = await open_editor((state) => {
            state.channel_subscribers[9] = {status: "loaded", subscribed: {11: true}};
        });
        press("Escape", {}, first_field);
        message_edits(app.state).keep_typed(2, {
            content: "@**King Hamlet**",
            original: "@**King Hamlet**",
        });
        control(app, 2, "edit").click();
        await settle();
        const field = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(field.value).toBe("@**King Hamlet**");
        type(field, `${field.value} and more`);
        expect(banner_texts(app)).toEqual([]);
        app.dispose();
    });

    it("asks before notifying everyone in a large channel", async () => {
        const {app, field} = await open_editor((state) => {
            state.channels[9]!.subscriber_count = 40;
            state.realm.realm_can_mention_many_users_group = 14;
        });
        const saves = (): unknown[] =>
            app.actions.calls.filter(([name]) => name === "edit_message");
        type(field, "@**all** hi");
        save_button(app).click();
        await settle();
        expect(banner_texts(app)[0]).toContain(
            "Are you sure you want to send @-mention notifications to the 40 users",
        );
        expect(saves()).toEqual([]);
        row(app, 2).querySelector<HTMLButtonElement>(":scope .compose-banner button")!.click();
        await settle();
        expect(saves()).toHaveLength(1);
        app.dispose();
    });

    it("does not save a mention of everyone that is not allowed", async () => {
        const {app, field} = await open_editor((state) => {
            state.channels[9]!.subscriber_count = 40;
            state.realm.realm_can_mention_many_users_group = {
                direct_members: [],
                direct_subgroups: [],
            };
        });
        type(field, "@**all** hi");
        save_button(app).click();
        await settle();
        expect(banner_texts(app)).toEqual([
            "You do not have permission to use @all mentions in this channel.",
        ]);
        expect(app.actions.calls.filter(([name]) => name === "edit_message")).toEqual([]);
        app.dispose();
    });
});

describe("the edit form's compose tools", () => {
    it("suggests mentions, and picks one with Enter instead of saving", async () => {
        const {app, field} = await open_editor((state) => {
            state.user_settings.enter_sends = true;
        });
        type(field, "Hi @King");
        expect(options()).toEqual(["King Hamlet"]);
        press("Enter", {}, field);
        expect(field.value).toBe("Hi @**King Hamlet** ");
        expect(app.actions.calls.filter(([name]) => name === "edit_message")).toEqual([]);
        // Escape closes the list first, then the form.
        type(field, "Hi @King");
        press("Escape", {}, field);
        expect(options()).toEqual([]);
        expect(row(app, 2).querySelector(".message-edit-form")).not.toBeNull();
        press("Escape", {}, field);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        app.dispose();
    });

    it("tabs from the message to Save, Cancel and then the tools", async () => {
        const {app} = await open_editor();
        const buttons = [
            ...row(app, 2).querySelectorAll<HTMLButtonElement>(
                ":scope .message-edit-footer button",
            ),
        ];
        expect(
            buttons
                .slice(0, 3)
                .map((button) => button.getAttribute("aria-label") ?? button.textContent),
        ).toEqual(["Save", "Cancel", "Add to message"]);
        expect(buttons.every((button) => button.tabIndex === 0)).toBe(true);
        app.dispose();
    });

    it("formats with the toolbar and the keyboard shortcuts", async () => {
        const {app, field} = await open_editor();
        type(field, "word");
        field.setSelectionRange(0, 4);
        press("b", {ctrlKey: true}, field);
        expect(field.value).toBe("**word**");
        field.setSelectionRange(2, 6);
        row(app, 2).querySelector<HTMLButtonElement>(".compose-formatting-toggle")!.click();
        flush();
        row(app, 2).querySelector<HTMLButtonElement>('[data-format-type="italic"]')!.click();
        flush();
        expect(field.value).toBe("***word***");
        field.setSelectionRange(3, 7);
        press("L", {ctrlKey: true, shiftKey: true}, field);
        expect(field.value).toBe("***[word](url)***");
        // As in Zulip, a message cannot become a poll or to-do list.
        expect(add_menu_item("compose-add-poll-item", row(app, 2))).toBeNull();
        expect(add_menu_item("compose-add-todo-item", row(app, 2))).toBeNull();
        app.dispose();
    });

    it("previews the message, rendered by the server", async () => {
        const {app, field} = await open_editor();
        type(field, "Hello");
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-preview-button")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["render_message", "Hello"]);
        expect(field.hidden).toBe(true);
        expect(row(app, 2).querySelector(".message-edit-preview")!.textContent).toBe("Hello");
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-preview-button")!.click();
        flush();
        expect(field.hidden).toBe(false);
        expect(row(app, 2).querySelector(".message-edit-preview")).toBeNull();
        app.dispose();
    });

    it("says that a dropped folder can't be uploaded", async () => {
        const {app, field} = await open_editor();
        const event = new Event("drop", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "dataTransfer", {
            value: {
                files: [new File([""], "photos")],
                items: [
                    {kind: "file", webkitGetAsEntry: () => ({isDirectory: true, name: "photos"})},
                ],
            },
        });
        field.dispatchEvent(event);
        flush();
        expect(event.defaultPrevented).toBe(true);
        expect(problem_texts(row(app, 2))).toEqual(["photos:Folders can't be addedChoose files"]);
        expect(app.actions.calls).not.toContainEqual(["upload_file", "photos"]);
        app.dispose();
    });

    it("uploads pasted files into the message", async () => {
        const {app, field} = await open_editor();
        type(field, "See");
        const event = new Event("paste", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "clipboardData", {
            value: {
                files: [new File(["x"], "notes.txt", {type: "text/plain"})],
                getData: () => "",
            },
        });
        field.dispatchEvent(event);
        flush();
        expect(event.defaultPrevented).toBe(true);
        expect(chip_texts(row(app, 2))).toEqual(["notes.txt0%"]);
        // Save waits for the upload.
        expect(row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.disabled).toBe(
            true,
        );
        await settle();
        expect(app.actions.calls).toContainEqual(["upload_file", "notes.txt"]);
        expect(field_with_files(row(app, 2))).toBe("See\n‹notes.txt›\n");
        expect(chip_texts(row(app, 2))).toEqual(["notes.txt"]);
        expect(row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.disabled).toBe(
            false,
        );
        app.dispose();
    });

    it("closes only the question about pasted text on Escape", async () => {
        const {app, field} = await open_editor();
        const event = new Event("paste", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "clipboardData", {
            value: {
                files: [],
                getData: (type: string) => (type === "text" ? "a".repeat(5000) : ""),
            },
        });
        field.dispatchEvent(event);
        await settle();
        const paste = row(app, 2).querySelector<HTMLElement>(".compose-banner-paste-button")!;
        await vi.waitFor(() => {
            expect(document.activeElement).toBe(paste);
        });
        press("ArrowDown", {}, paste);
        expect(paste.isConnected).toBe(true);
        press("Escape", {}, paste);
        flush();
        expect(paste.isConnected).toBe(false);
        expect(document.activeElement).toBe(field);
        press("Escape", {}, field);
        flush();
        expect(field.isConnected).toBe(false);
        app.dispose();
    });

    it("saves an empty message, whose content the server marks as deleted", async () => {
        const {app, field} = await open_editor();
        type(field, "");
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.click();
        await settle();
        expect(app.actions.calls.find(([name]) => name === "edit_message")?.slice(0, 3)).toEqual([
            "edit_message",
            2,
            "",
        ]);
        app.dispose();
    });

    it("inserts an emoji from the picker", async () => {
        const {app, field} = await open_editor();
        row(app, 2).querySelector<HTMLButtonElement>(".compose-emoji-button")!.click();
        await settle();
        expect(document.querySelector(".compose-emoji-picker")).not.toBeNull();
        expect(document.activeElement).not.toBe(field);
        app.dispose();
        expect(document.querySelector(".compose-emoji-picker")).toBeNull();
    });

    it("inserts a call named after the message's conversation", async () => {
        const {app, field} = await open_editor((state) => {
            Object.assign(state.settings_data, {
                realm_video_chat_provider: 4,
                realm_available_video_chat_providers: {
                    big_blue_button: {name: "BigBlueButton", id: 4},
                },
            });
        });
        const fetch_mock = stub_fetch_routes({
            "/json/calls/bigbluebutton/create": () =>
                success_response({url: "/calls/bigbluebutton/join?id=7"}),
        });
        type(field, "Talk here:");
        use_tool("compose-video-call-item", row(app, 2));
        await settle();
        const url = new URL(request_url(fetch_mock.mock.calls[0]![0]), "http://localhost");
        expect(url.searchParams.get("meeting_name")).toBe("#Denmark > lunch meeting");
        expect(field.value).toBe(
            "Talk here:\n[Join video call.](/calls/bigbluebutton/join?id=7)\n",
        );
        app.dispose();
        vi.unstubAllGlobals();
    });

    it("shows the characters left near the limit, and does not save past it", async () => {
        const {app, field} = await open_editor((state) => {
            state.realm.max_message_length = 1000;
        });
        type(field, "x".repeat(200));
        const indicator = row(app, 2).querySelector<HTMLElement>(".compose-limit-indicator")!;
        expect(indicator.textContent).toBe("800 characters left");
        expect(indicator.dataset["tooltip"]).toBe("Maximum message length: 1000 characters");
        type(field, "x".repeat(1001));
        expect(problem_texts(row(app, 2))).toEqual(["1 character too many"]);
        const save = row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!;
        expect(save.disabled).toBe(true);
        expect(save.dataset["tooltip"]).toBe(
            "Message length shouldn't be greater than 1000 characters.",
        );
        press("Enter", {ctrlKey: true}, field);
        await settle();
        expect(app.actions.calls.filter(([name]) => name === "edit_message")).toEqual([]);
        app.dispose();
    });
});

describe("the edit time limit", () => {
    it("words the time left as Zulip does", () => {
        expect(timer_text(2 * 86400 + 3 * 3600 + 59)).toBe("2 days and 3 hr to edit");
        expect(timer_text(86400)).toBe("1 day to edit");
        expect(timer_text(2 * 3600 + 5 * 60)).toBe("2 hr and 5 min to edit");
        expect(timer_text(3600)).toBe("1 hr to edit");
        expect(timer_text(600)).toBe("10 min to edit");
        expect(timer_text(60)).toBe("1 min to edit");
        expect(timer_text(59)).toBe("55 sec to edit");
        expect(timer_text(10)).toBe("10 sec to edit");
        expect(timer_text(9)).toBe("9 sec to edit");
        expect(timer_text(0)).toBe("Time's up!");
    });

    it("names the limit in its largest exact unit", () => {
        const limit = (seconds: number): string | undefined =>
            /content to (.+) after/.exec(get_edit_time_limit_tooltip(seconds))?.[1];
        expect(limit(30)).toBe("30 seconds");
        expect(limit(60)).toBe("1 minute");
        expect(limit(90 * 60)).toBe("90 minutes");
        expect(limit(2 * 3600)).toBe("2 hours");
        expect(limit(86400)).toBe("1 day");
    });

    it("gives at least ten seconds, and nothing without a limit", () => {
        expect(edit_seconds_left(1000, 600, 1_000_000)).toBe(600);
        expect(edit_seconds_left(1000, 600, 1_595_500)).toBe(10);
        expect(edit_seconds_left(1000, null, 1_000_000)).toBeUndefined();
        expect(edit_seconds_left(1000, 0, 1_000_000)).toBeUndefined();
    });

    it("counts down, and stops saving when the time is up", async () => {
        // In the middle of a second, as the seconds left are rounded.
        const now = Math.floor(Date.now() / 1000) * 1000 + 500;
        vi.useFakeTimers({toFake: ["setInterval", "Date"], now});
        const {app, field} = await open_editor((state) => {
            state.realm.realm_message_content_edit_limit_seconds = 75;
        });
        const timer = (): HTMLElement => row(app, 2).querySelector(".message-edit-timer")!;
        // Message 2 was sent 10 seconds ago.
        expect(timer().textContent).toBe("1 min to edit");
        expect(timer().dataset["tooltip"]).toBe(
            "This organization is configured to restrict editing of message content to 1 minute after it is sent.",
        );
        type(field, "Edited");
        // Less half a second, 64 seconds were left.
        vi.advanceTimersByTime(59_000);
        flush();
        expect(timer().textContent).toBe("5 sec to edit");
        vi.advanceTimersByTime(5000);
        flush();
        expect(timer().textContent).toBe("Time's up!");
        expect(timer().classList.contains("message-edit-timer-expired")).toBe(true);
        expect(row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.disabled).toBe(
            true,
        );
        expect(
            row(app, 2).querySelector<HTMLElement>(".message-edit-save")!.dataset["tooltip"],
        ).toBe("You can no longer save changes to this message.");
        // The text stays, for the user to copy.
        expect(field.value).toBe("Edited");
        app.dispose();
    });

    it("shows no timer without a limit", async () => {
        const {app} = await open_editor((state) => {
            state.realm.realm_message_content_edit_limit_seconds = null;
        });
        expect(row(app, 2).querySelector(".message-edit-timer")).toBeNull();
        app.dispose();
    });
});

describe("the edit form's preview", () => {
    it("shows and hides with Alt+P", async () => {
        const {app, field} = await open_editor();
        const button = row(app, 2).querySelector(".message-edit-preview-button")!;
        press("p", {altKey: true}, field);
        expect(button.ariaPressed).toBe("true");
        press("p", {altKey: true}, button);
        expect(button.ariaPressed).toBe("false");
        app.dispose();
    });
});

describe("a message's source", () => {
    it("is read only, and copies and closes", async () => {
        const write_text = vi.fn(async (_text: string) => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const state = make_state();
        const app = render_with_app(() => <MessageFeed narrow={narrow} />, {state});
        await settle();
        control(app, 1, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-source")!.click();
        await settle();
        const field = row(app, 1).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(field.readOnly).toBe(true);
        // No compose tools on a source.
        expect(row(app, 1).querySelector(".compose-toolbar-buttons")).toBeNull();
        expect(row(app, 1).querySelector(".message-edit-timer")).toBeNull();
        const copy = row(app, 1).querySelector<HTMLButtonElement>(".message-edit-copy")!;
        expect(copy.getAttribute("aria-label")).toBe("Copy and close");
        vi.useFakeTimers({toFake: ["setTimeout"]});
        copy.click();
        await vi.waitFor(() => {
            flush();
            expect(copy.querySelector(".zulip-icon-check")).not.toBeNull();
            expect(write_text).toHaveBeenCalledWith("Raw content of 1");
        });
        expect(row(app, 1).querySelector(".message-edit-form")).not.toBeNull();
        vi.advanceTimersByTime(1000);
        flush();
        expect(row(app, 1).querySelector(".message-edit-form")).toBeNull();
        app.dispose();
    });
});

describe("saving over someone else's edit", () => {
    it("warns first, and then saves over it", async () => {
        const saves: unknown[] = [];
        let raw_content = "Hello";
        const app = render_with_app(() => <MessageFeed narrow={narrow} />, {
            state: make_state(),
            actions: {
                async get_raw_content() {
                    await Promise.resolve();
                    return raw_content;
                },
                async edit_message(_message_id, content, options) {
                    saves.push([content, options?.prev_content]);
                    await Promise.resolve();
                    if (options?.prev_content !== raw_content) {
                        throw new ApiError({
                            msg: "'prev_content_sha256' value does not match the expected value.",
                            code: "EXPECTATION_MISMATCH",
                            http_status: 400,
                        });
                    }
                    return [];
                },
            },
        });
        await settle();
        control(app, 2, "edit").click();
        await settle();
        const form = (): Element | null => row(app, 2).querySelector(".message-edit-form");
        type(form()!.querySelector<HTMLTextAreaElement>(".message-edit-textarea")!, "Mine");
        raw_content = "Theirs";
        const save_button = form()!.querySelector<HTMLButtonElement>(".message-edit-save")!;
        save_button.click();
        await settle();
        expect(form()!.querySelector(".message-edit-error")!.textContent).toBe(
            "Error editing message: Message was edited by another client.",
        );
        save_button.click();
        await settle();
        expect(form()).toBeNull();
        expect(saves).toEqual([
            ["Mine", "Hello"],
            ["Mine", "Theirs"],
        ]);
        app.dispose();
    });
});

describe("local echo of an edit", () => {
    // Edits that echo as the data layer does, and finish when the test
    // says.
    function echoing_edits(): {
        actions: Partial<AppActions>;
        bind: (app: RenderedApp) => void;
        finish: (error?: Error) => Promise<void>;
    } {
        let app: RenderedApp | undefined;
        let pending: PromiseWithResolvers<void> | undefined;
        return {
            actions: {
                async edit_message(message_id, content, options) {
                    app!.update((draft) => {
                        echo_edit(draft, message_id, plain_text_local_echo(content));
                    });
                    options?.on_echo?.();
                    pending = Promise.withResolvers();
                    try {
                        await pending.promise;
                    } catch (error) {
                        app!.update((draft) => {
                            end_pending_edit(draft, message_id, {restore: true});
                        });
                        throw error;
                    }
                    app!.update((draft) => {
                        end_pending_edit(draft, message_id, {restore: false});
                    });
                    return [];
                },
            },
            bind(rendered) {
                app = rendered;
            },
            async finish(error) {
                if (error === undefined) {
                    pending!.resolve();
                } else {
                    pending!.reject(error);
                }
                await settle();
            },
        };
    }

    async function edit(
        edits: ReturnType<typeof echoing_edits>,
    ): Promise<{app: RenderedApp; field: HTMLTextAreaElement}> {
        const app = render_with_app(() => <MessageFeed narrow={narrow} />, {
            state: make_state(),
            actions: edits.actions,
        });
        edits.bind(app);
        await settle();
        control(app, 2, "edit").click();
        await settle();
        const field = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        type(field, "Edited");
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-save")!.click();
        await settle();
        return {app, field};
    }

    const notice = (app: RenderedApp): string | null | undefined =>
        row(app, 2).querySelector(".message-edited-notice")?.textContent;

    it("closes the form at once, and shows the edit as saving", async () => {
        const edits = echoing_edits();
        const {app} = await edit(edits);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(row(app, 2).querySelector(".message-body")!.textContent).toBe("Edited");
        expect(notice(app)).toBe("Saving…");
        await edits.finish();
        expect(row(app, 2).querySelector(".message-body")!.textContent).toBe("Edited");
        expect(notice(app)).toBeUndefined();
        app.dispose();
    });

    it("opens the form again with the edit and its error when it fails", async () => {
        const edits = echoing_edits();
        const {app} = await edit(edits);
        await edits.finish(
            new ApiError({
                msg: "Message was edited by another client.",
                code: "BAD_REQUEST",
                http_status: 400,
            }),
        );
        expect(app.state.messages[2]?.content).toBe("<p>Me</p>");
        expect(notice(app)).toBeUndefined();
        const field = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(field.value).toBe("Edited");
        expect(row(app, 2).querySelector(".message-edit-error")!.textContent).toBe(
            "Message was edited by another client.",
        );
        // Cancel leaves the message as it was.
        row(app, 2).querySelector<HTMLButtonElement>(".message-edit-cancel")!.click();
        flush();
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(row(app, 2).querySelector(".message-body")!.textContent).toBe("Me");
        app.dispose();
    });

    it("opens the form again without the focus while the user writes elsewhere", async () => {
        const edits = echoing_edits();
        const {app} = await edit(edits);
        const elsewhere = document.createElement("input");
        app.container.append(elsewhere);
        elsewhere.focus();
        await edits.finish(new Error("No answer"));
        expect(row(app, 2).querySelector(".message-edit-textarea")).toHaveProperty(
            "value",
            "Edited",
        );
        expect(document.activeElement).toBe(elsewhere);
        app.dispose();
    });
});

it("keeps the height that the user gave the field", async () => {
    const {app, field} = await open_editor();
    // As the browser does while its corner is dragged.
    field.style.setProperty("height", "200px");
    type(field, "More");
    expect(field.style.height).toBe("200px");
    window.dispatchEvent(new Event("resize"));
    expect(field.style.height).not.toBe("200px");
    app.dispose();
});

describe("an unfinished edit", () => {
    function show_messages(app: RenderedApp, message_ids: number[]): void {
        app.update((draft) => {
            draft.narrows[narrow_key(narrow)]!.message_ids = message_ids;
        });
        flush();
    }

    it("is there when its message comes back, without taking the focus", async () => {
        const {app, field} = await open_editor();
        expect(document.activeElement).toBe(field);
        type(field, "Half written");
        show_messages(app, [1]);
        expect(document.querySelector(".message-edit-form")).toBeNull();
        show_messages(app, [1, 2]);
        await settle();
        const field_again = row(app, 2).querySelector<HTMLTextAreaElement>(
            ".message-edit-textarea",
        )!;
        expect(field_again).not.toBe(field);
        expect(field_again.value).toBe("Half written");
        expect(document.activeElement).not.toBe(field_again);
        app.dispose();
    });

    it("stays open while another message is edited, and is forgotten on cancel", async () => {
        const {app, field} = await open_editor((state) => {
            state.messages[1]!.sender_id = state.current_user_id;
        });
        type(field, "Half written");
        control(app, 1, "edit").click();
        await settle();
        expect(document.activeElement).toBe(row(app, 1).querySelector(".message-edit-textarea"));
        expect(field.isConnected).toBe(true);
        expect(field.value).toBe("Half written");
        press("Escape", {}, field);
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        expect(row(app, 1).querySelector(".message-edit-form")).not.toBeNull();
        control(app, 2, "edit").click();
        await settle();
        expect(
            row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!.value,
        ).not.toBe("Half written");
        app.dispose();
    });
});
