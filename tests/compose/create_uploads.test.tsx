import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import type {Uploads} from "../../src/compose/create_uploads.tsx";
import {create_uploads} from "../../src/compose/create_uploads.tsx";
import {file_token, find_file_tokens} from "../../src/compose/file_tokens.ts";
import {MessageProblems} from "../../src/compose/message_problems.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {chip_texts, field_with_files, problem_texts} from "../fixtures/message_files.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

type Upload = PromiseWithResolvers<{url: string; filename: string}> & {
    signal: AbortSignal | undefined;
    on_progress: ((fraction: number) => void) | undefined;
};

let app: RenderedApp;
let uploads: Upload[];

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
    uploads = [];
});

afterEach(() => {
    app.dispose();
    vi.restoreAllMocks();
    localStorage.clear();
});

function mount(change?: (state: AppState) => void): void {
    const state = make_app_state();
    change?.(state);
    const actions = make_fake_actions();
    actions.upload_file = async (_file, {signal, on_progress}) => {
        const upload = {
            ...Promise.withResolvers<{url: string; filename: string}>(),
            signal,
            on_progress,
        };
        uploads.push(upload);
        return upload.promise;
    };
    app = render_with_app(
        () => <ComposeBox narrow={{kind: "topic", channel_id: 9, topic: "files"}} />,
        {state, actions},
    );
    click(".compose-reply-button");
}

function click(selector: string): void {
    app.container.querySelector<HTMLElement>(selector)!.click();
    flush();
}

const field = (): HTMLTextAreaElement =>
    app.container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
const send_text = (): string => app.container.querySelector(".compose-send-button")!.textContent;

function type(text: string): void {
    field().value = text;
    field().dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function choose(selector: string, files: File[]): void {
    const input = app.container.querySelector<HTMLInputElement>(selector)!;
    Object.defineProperty(input, "files", {value: files, configurable: true});
    input.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function add_files(...files: File[]): void {
    choose(".compose-file-input", files);
}

const text_file = (name: string, size = 5): File =>
    new File(["x".repeat(size)], name, {type: "text/plain"});

// Selects text and copies, cuts or pastes. The clipboard goes from one to
// the next.
function use_clipboard(
    event_type: "copy" | "cut" | "paste",
    clipboard: Map<string, string>,
    [start, end] = [0, field().value.trimEnd().length],
): void {
    field().setSelectionRange(start, end);
    const event = new Event(event_type, {cancelable: true});
    Object.defineProperty(event, "clipboardData", {
        value: {
            files: [],
            types: ["text/plain"],
            getData: (format: string) => clipboard.get(format) ?? "",
            setData: (format: string, data: string) => clipboard.set(format, data),
        },
    });
    field().dispatchEvent(event);
    flush();
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

async function finish(upload: Upload, name: string): Promise<void> {
    upload.resolve({url: `/user_uploads/2/ab/${name}`, filename: name});
    await settle();
}

function sent_messages(): unknown[] {
    return app.actions.calls.filter(([name]) => name === "send_message").map((call) => call[2]);
}

describe("files in a message", () => {
    it("tells two files with the same name apart", async () => {
        mount();
        add_files(text_file("image.png"), text_file("image.png"));
        expect(field_with_files(app.container)).toBe("‹image.png›\n‹image.png (2)›\n");
        await finish(uploads[1]!, "second.png");
        await finish(uploads[0]!, "first.png");
        click(".compose-send-button");
        expect(sent_messages()).toEqual([
            "[first.png](/user_uploads/2/ab/first.png)\n[second.png](/user_uploads/2/ab/second.png)",
        ]);
        // The next message starts again.
        add_files(text_file("image.png"));
        expect(field_with_files(app.container)).toBe("‹image.png›\n");
    });

    it("says how much of all files is uploaded, by their size", () => {
        mount();
        add_files(text_file("small", 99), text_file("large", 299));
        uploads[1]!.on_progress?.(0.5);
        flush();
        expect(send_text()).toBe("Uploading, 37%");
        // A file that was removed does not count.
        click(".compose-file-chip-remove");
        expect(send_text()).toBe("Uploading, 50%");
        uploads[0]!.on_progress?.(1);
        flush();
        expect(send_text()).toBe("Uploading, 50%");
    });

    it("waits for the connection", () => {
        const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
        mount();
        add_files(text_file("a.txt"));
        expect(chip_texts(app.container)).toEqual(["a.txtoffline, waiting"]);
        online.mockReturnValue(true);
        window.dispatchEvent(new Event("online"));
        flush();
        expect(chip_texts(app.container)).toEqual(["a.txt0%"]);
    });

    it("fits the chips in the lines of the field, also once a phone is turned", () => {
        const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(700);
        vi.spyOn(globalThis, "getComputedStyle").mockReturnValue(
            Object.assign(document.createElement("div").style, {paddingInline: "10px"}),
        );
        const screen_width = vi.spyOn(window.screen, "width", "get").mockReturnValue(1000);
        const long_name = "a name that fits it.txt";
        mount();
        add_files(text_file("a.txt"));
        expect(chip_texts(app.container)).toEqual(["a.txt0%"]);
        width.mockReturnValue(130);
        add_files(text_file("b.txt"));
        // There is no room to say how much is uploaded.
        expect(chip_texts(app.container)).toEqual(["a.txt", "b.txt"]);

        type("");
        width.mockReturnValue(700);
        add_files(text_file(long_name));
        expect(chip_texts(app.container)).toEqual([`${long_name}0%`]);
        type("");
        screen_width.mockReturnValue(280);
        add_files(text_file(long_name));
        expect(chip_texts(app.container)).toEqual(["a name t…ts it.txt"]);
    });

    it("fits the chips of a draft in a box that is still to open", () => {
        vi.spyOn(window.screen, "width", "get").mockReturnValue(280);
        mount((state) => {
            compose_drafts(state).add({
                kind: "channel",
                channel_id: 9,
                topic: "files",
                content: "[a name that fits it.txt](/user_uploads/2/ab/it.txt)",
                updated_at: Date.now(),
                is_sending_saving: false,
            });
        });
        expect(chip_texts(app.container)).toEqual(["a name t…ts it.txt"]);
    });

    it("shows the files of a draft, and saves them in it", async () => {
        const markdown = "![cat.png](/user_uploads/2/ab/cat.png)";
        mount((state) => {
            compose_drafts(state).add({
                kind: "channel",
                channel_id: 9,
                topic: "files",
                content: `See ${markdown}`,
                updated_at: Date.now(),
                is_sending_saving: false,
            });
        });
        expect(field_with_files(app.container)).toBe("See ‹cat.png› ");
        type(`${field().value}here`);
        const drafts = Object.values(compose_drafts(app.state).get_all());
        expect(drafts.map(({content}) => content)).toEqual([`See ${markdown} here`]);
        click(".compose-send-button");
        await settle();
        expect(sent_messages()).toEqual([`See ${markdown} here`]);
    });

    it("puts other files in the place of one that is too large", () => {
        mount((state) => {
            state.realm.max_file_upload_size_mib = 1;
        });
        add_files(text_file("large", 1024 * 1024 + 1));
        type(`Before\n${field().value}after`);
        const input = app.container.querySelector<HTMLInputElement>(".message-problem-file-input")!;
        const opened = vi.spyOn(input, "click").mockReturnValue();
        click(".message-problem-fix");
        expect(opened).toHaveBeenCalledOnce();
        expect(input.multiple).toBe(false);
        // Canceling the chooser changes nothing.
        choose(".message-problem-file-input", []);
        expect(field_with_files(app.container)).toBe("Before\n‹large›\nafter");
        choose(".message-problem-file-input", [text_file("small")]);
        expect(field_with_files(app.container)).toBe("Before\n‹small›\nafter");
        expect(chip_texts(app.container)).toEqual(["small0%"]);
        expect(problem_texts(app.container)).toEqual([]);
    });

    it("keeps the focus in the text when a chip is pressed", () => {
        mount((state) => {
            state.realm.max_file_upload_size_mib = 1;
        });
        add_files(text_file("a", 1024 * 1024 + 1));
        const press = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
        app.container.querySelector(".compose-file-chip-name")!.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
    });

    it("highlights the problem of the chip that is pressed", () => {
        mount((state) => {
            state.realm.max_file_upload_size_mib = 1;
        });
        add_files(text_file("a", 1024 * 1024 + 1), text_file("b", 1024 * 1024 + 1), text_file("c"));
        const picked = (): string[] =>
            Array.from(
                app.container.querySelectorAll(
                    ".message-problem-picked, .compose-file-chip-picked",
                ),
                (element) => element.textContent.replaceAll(/[\u{2068}\u{2069}]/gu, ""),
            );
        const chips = app.container.querySelectorAll<HTMLElement>(".compose-file-chip");
        chips[1]!.click();
        flush();
        expect(picked()).toEqual(["b", "b:Too large: 1.1 MB, limit 1 MBChoose another"]);
        chips[1]!.click();
        flush();
        expect(picked()).toEqual([]);
        // Nothing is wrong with it.
        chips[2]!.click();
        flush();
        expect(picked()).toEqual([]);
    });

    it("deletes what is left of a file that an edit damages", () => {
        mount();
        add_files(text_file("a file.txt"));
        type(field().value.slice(0, 12));
        expect(field().value).toBe("");
    });

    it("tries again, from the beginning", async () => {
        mount();
        add_files(text_file("a.txt", 9));
        uploads[0]!.on_progress?.(0.4);
        uploads[0]!.reject(new TypeError("Failed to fetch"));
        await settle();
        expect(problem_texts(app.container)).toEqual(["a.txt:Connection lost at 40%Try again"]);
        // There is nothing else to send.
        expect(send_text()).toBe("Send");
        click(".message-problem-fix");
        expect(problem_texts(app.container)).toEqual([]);
        expect(chip_texts(app.container)).toEqual(["a.txt0%"]);
        expect(document.activeElement).toBe(field());
        await finish(uploads[1]!, "a.txt");
        click(".compose-send-button");
        expect(sent_messages()).toEqual(["[a.txt](/user_uploads/2/ab/a.txt)"]);
    });

    it("copies files as Markdown, and pastes them as chips", async () => {
        mount();
        add_files(text_file("a.txt"), text_file("b.txt"));
        await finish(uploads[0]!, "a.txt");
        const clipboard = new Map<string, string>();
        use_clipboard("copy", clipboard);
        expect(clipboard.get("text/plain")).toBe("[a.txt](/user_uploads/2/ab/a.txt)\nb.txt");
        type("");
        expect(uploads[1]!.signal?.aborted).toBe(true);
        use_clipboard("paste", clipboard);
        expect(chip_texts(app.container)).toEqual(["a.txt", "b.txt0%"]);
        // It uploads again.
        expect(uploads).toHaveLength(3);
        await finish(uploads[2]!, "b.txt");
        click(".compose-send-button");
        // In another message, they are not known.
        use_clipboard("paste", clipboard);
        expect(chip_texts(app.container)).toEqual([]);
    });

    it("moves one of two files with the same name", async () => {
        mount();
        add_files(text_file("image.png"), text_file("image.png"));
        const [, second] = find_file_tokens(field().value);
        const clipboard = new Map<string, string>();
        use_clipboard("cut", clipboard, [second!.start, second!.end]);
        use_clipboard("paste", clipboard, [0, 0]);
        await finish(uploads[0]!, "first.png");
        await finish(uploads[2]!, "second.png");
        click(".compose-send-button");
        expect(sent_messages()).toEqual([
            "[second.png](/user_uploads/2/ab/second.png)[first.png](/user_uploads/2/ab/first.png)",
        ]);
    });

    it("takes the result of an upload while nobody can write", async () => {
        mount();
        add_files(text_file("a.txt"));
        field().disabled = true;
        await finish(uploads[0]!, "a.txt");
        field().disabled = false;
        click(".compose-send-button");
        expect(sent_messages()).toEqual(["[a.txt](/user_uploads/2/ab/a.txt)"]);
    });

    it.for(["another conversation", "closing"])(
        "saves a draft without what is still uploading: %s",
        async (way) => {
            mount();
            type("Some text");
            add_files(text_file("a.txt"));
            const compose = compose_controller(app.state);
            if (way === "closing") {
                compose.cancel();
            } else {
                compose.request({
                    kind: "start",
                    options: {message_type: "dm", trigger: "narrow", user_ids: [11]},
                });
            }
            await settle();
            expect(uploads[0]!.signal?.aborted).toBe(true);
            const drafts = Object.values(compose_drafts(app.state).get_all());
            expect(drafts.map(({content}) => content.trim())).toEqual(["Some text"]);
        },
    );

    it("gives another file with the same name the same place", () => {
        mount((state) => {
            state.realm.max_file_upload_size_mib = 1;
        });
        add_files(text_file("plan.pdf", 1024 * 1024 + 1));
        choose(".message-problem-file-input", [text_file("never opened")]);
        expect(chip_texts(app.container)).toEqual(["plan.pdf"]);
        vi.spyOn(HTMLInputElement.prototype, "click").mockReturnValue();
        click(".message-problem-fix");
        choose(".message-problem-file-input", [text_file("plan.pdf")]);
        expect(chip_texts(app.container)).toEqual(["plan.pdf0%"]);
        // Nothing to send but what is left out.
        uploads[0]!.reject(new Error("no"));
    });

    it("leaves a joiner alone that the user has pasted", async () => {
        mount();
        type("w\u{2060}j ");
        add_files(text_file("a.txt"));
        field().blur();
        await finish(uploads[0]!, "a.txt");
        expect(field_with_files(app.container)).toBe("w\u{2060}j \n‹a.txt›\n");
    });

    it("saves what is uploaded for the next session, and goes on", async () => {
        mount();
        add_files(text_file("a.txt"), text_file("b.txt"));
        await finish(uploads[0]!, "a.txt");
        const saved = (): string[] =>
            Object.values(compose_drafts(app.state).get_all()).map(({content}) => content);
        compose_controller(app.state).save_for_next_session();
        expect(saved()).toEqual(["[a.txt](/user_uploads/2/ab/a.txt)\n"]);
        type(`${field().value}more`);
        expect(saved()[0]).toContain("[a.txt](/user_uploads/2/ab/a.txt)");
        expect(uploads[1]!.signal?.aborted).toBe(false);
    });

    it("leaves no placeholder when the box goes away with its page", () => {
        mount();
        type("Hi");
        add_files(text_file("a.txt"));
        const {state} = app;
        app.dispose();
        flush();
        expect(uploads[0]!.signal?.aborted).toBe(true);
        expect(compose_controller(state).snapshot().content).toBe("Hi\n");
    });

    it("goes on undoing until files are whole", async () => {
        mount();
        add_files(text_file("a file.txt"));
        const text = field().value;
        const undo = vi.fn();
        Object.defineProperty(document, "execCommand", {value: undo, configurable: true});
        const undo_to = async (value: string): Promise<void> => {
            field().dispatchEvent(
                new InputEvent("beforeinput", {inputType: "historyUndo", bubbles: true}),
            );
            type(value);
            await settle();
        };
        await undo_to(text.slice(0, 12));
        expect(undo).toHaveBeenCalledExactlyOnceWith("undo", false, "");
        await undo_to(text);
        expect(undo).toHaveBeenCalledOnce();
        Reflect.deleteProperty(document, "execCommand");
    });

    it("starts a new message without what is still uploading", () => {
        mount();
        type("Some text");
        add_files(text_file("a.txt"));
        click(".compose-send-options");
        const item = [...document.querySelectorAll<HTMLElement>("[role^=menuitem], button")].find(
            ({textContent}) => textContent.includes("start a new message"),
        );
        item!.click();
        flush();
        expect(field().value).toBe("");
        expect(uploads[0]!.signal?.aborted).toBe(true);
        const drafts = Object.values(compose_drafts(app.state).get_all());
        expect(drafts.map(({content}) => content)).toEqual(["Some text\n"]);
    });
});

describe("a message that is too long", () => {
    beforeEach(() => {
        mount((state) => {
            state.realm.max_message_length = 20;
            state.realm.max_file_upload_size_mib = 1;
        });
    });

    it("becomes two, the second as a draft until the first is sent", async () => {
        type("The first part is a second one");
        expect(app.container.querySelector(".message-layer-over")!.textContent).toBe("second one");
        expect(problem_texts(app.container)).toEqual([
            "10 characters too manySplit into 2 messages",
        ]);
        click(".message-problem-fix");
        expect(field().value).toBe("The first part is a");
        expect(problem_texts(app.container)).toEqual([
            "The rest opens once this message is sentPut it back",
        ]);
        click(".compose-send-button");
        await settle();
        expect(sent_messages()).toEqual(["The first part is a"]);
        expect(field().value).toBe("second one");
        expect(problem_texts(app.container)).toEqual([]);
        click(".compose-send-button");
        await settle();
        expect(sent_messages()).toEqual(["The first part is a", "second one"]);
        expect(compose_drafts(app.state).get_all()).toEqual({});
    });

    it.for([
        "The first part is a second one",
        "The first part is\n\nhere",
        "A_word_that_is_much_too_long",
    ])("becomes one again: %s", (text) => {
        type(text);
        click(".message-problem-fix");
        expect(field().value).not.toBe(text);
        click(".message-problem-fix");
        expect(field().value).toBe(text);
        expect(Object.keys(compose_drafts(app.state).get_all())).toHaveLength(1);
    });

    it("is as before after undoing, and split again after redoing", () => {
        const text = "The first part is a second one";
        type(text);
        click(".message-problem-fix");
        type(text);
        const drafts = (): string[] =>
            Object.values(compose_drafts(app.state).get_all())
                .map(({content}) => content)
                .toSorted();
        expect(drafts()).toEqual([text]);
        type("The first part is a");
        expect(drafts()).toEqual(["The first part is a", "second one"]);
        expect(problem_texts(app.container)).toHaveLength(1);
        type(text);
        // Shortened by hand.
        type("The first part");
        expect(problem_texts(app.container)).toEqual([]);
        expect(drafts()).toEqual(["The first part"]);
    });

    it("forgets the rest with another message, or once it is deleted", () => {
        type("The first part is a second one");
        click(".message-problem-fix");
        const drafts = compose_drafts(app.state);
        const [draft_id] = Object.entries(drafts.get_all()).find(
            ([, {content}]) => content === "second one",
        )!;
        compose_controller(app.state).open_draft(draft_id);
        flush();
        expect(field().value).toBe("second one");
        expect(problem_texts(app.container)).toEqual([]);

        type("The first part is a second one");
        click(".message-problem-fix");
        expect(problem_texts(app.container)).toHaveLength(1);
        drafts.delete(Object.keys(drafts.get_all()));
        flush();
        expect(problem_texts(app.container)).toEqual([]);
    });

    it("has the earlier rest again after undoing a second split", () => {
        type("The first part is a second one");
        click(".message-problem-fix");
        type("The first part is a longer one");
        click(".message-problem-fix");
        type("The first part is a longer one");
        const drafts = Object.values(compose_drafts(app.state).get_all());
        expect(drafts.map(({content}) => content).toSorted()).toEqual([
            "The first part is a longer one",
            "second one",
        ]);
        type("The first part");
        expect(problem_texts(app.container)).toEqual([
            "The rest opens once this message is sentPut it back",
        ]);
    });

    it("keeps the rest if it was changed, after undoing", () => {
        const text = "The first part is a second one";
        type(text);
        click(".message-problem-fix");
        const drafts = compose_drafts(app.state);
        const [draft_id, draft] = Object.entries(drafts.get_all()).find(
            ([, {content}]) => content === "second one",
        )!;
        drafts.edit(draft_id, {...draft, content: "changed"});
        type(text);
        expect(drafts.get(draft_id)?.content).toBe("changed");
    });

    it("adds the rest to what was changed meanwhile", () => {
        type("The first part is a second one");
        click(".message-problem-fix");
        type("Changed");
        click(".message-problem-fix");
        expect(field().value).toBe("Changed\n\nsecond one");
        expect(Object.keys(compose_drafts(app.state).get_all())).toHaveLength(1);
    });

    it("keeps a file that did not upload with the first part", () => {
        type("The first part is a second one");
        field().setSelectionRange(field().value.length, field().value.length);
        add_files(text_file("large", 1024 * 1024 + 1));
        click(".message-problem:first-child .message-problem-fix");
        expect(field_with_files(app.container)).toBe("The first part is a\n‹large›");
    });

    it("keeps the rest in one draft when the first part is split again", () => {
        type("The first part is a second one");
        click(".message-problem-fix");
        type("The first part is a longer one");
        click(".message-problem-fix");
        const drafts = Object.values(compose_drafts(app.state).get_all());
        expect(drafts.map(({content}) => content).toSorted()).toEqual([
            "The first part is a",
            "longer one\n\nsecond one",
        ]);
    });
});

it("shows a file of the rest of a message as the same chip again", async () => {
    mount((state) => {
        state.realm.max_message_length = 45;
    });
    type("The first part is followed by this ");
    field().setSelectionRange(field().value.length, field().value.length);
    add_files(text_file("a.txt"));
    await finish(uploads[0]!, "a.txt");
    click(".message-problem-fix");
    expect(field().value).toBe("The first part is followed by this");
    type("Changed");
    click(".message-problem-fix");
    expect(field_with_files(app.container)).toBe("Changed\n\n‹a.txt›");
});

describe("what others put into the message", () => {
    let shared: Uploads;

    beforeEach(() => {
        app = render_with_app(
            () => {
                let textarea: HTMLTextAreaElement | undefined;
                shared = create_uploads({
                    get_textarea: () => textarea,
                    content: () => "",
                    set_content: vi.fn(),
                    before_upload: vi.fn(),
                    is_new_message: false,
                    has_chips_for_links: false,
                });
                return (
                    <>
                        <textarea
                            ref={(element) => {
                                textarea = element;
                            }}
                            class="compose-textarea"
                        />
                        <MessageProblems uploads={shared} characters_over={0} picked={undefined} />
                    </>
                );
            },
            {state: make_app_state(), actions: make_fake_actions()},
        );
    });

    it("lists other errors until they are dismissed", () => {
        shared.add_error("No call");
        shared.add_error("No call either");
        flush();
        expect(problem_texts(app.container)).toEqual(["No call", "No call either"]);
        click(".message-problem-dismiss");
        expect(problem_texts(app.container)).toEqual(["No call either"]);
        expect(document.activeElement).toBe(field());
    });

    it("copies what only looks like a file as its name", () => {
        const text = file_token("a.txt");
        const set_data = vi.fn();
        shared.copy(text, {setData: set_data});
        expect(set_data).toHaveBeenCalledWith("text/plain", "a.txt");
    });

    it("puts a quote where its placeholder is, and shows the end to who writes there", () => {
        Object.defineProperty(field(), "scrollHeight", {value: 500});
        field().value = "[Quoting…]\nYes";
        field().setSelectionRange(0, 0);
        expect(shared.replace("[Quoting…]", "> No")).toBe(true);
        expect(field().value).toBe("> No\nYes");
        expect(field().scrollTop).toBe(0);
        expect(shared.replace("[Quoting…]", "> No")).toBe(false);

        field().focus();
        field().setSelectionRange(field().value.length, field().value.length);
        shared.replace("> No", "> No\n> No");
        expect(field().scrollTop).toBe(500);
    });
});
