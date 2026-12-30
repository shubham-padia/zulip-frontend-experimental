// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {copy_conversation_link} from "../src/copy_conversation_link.ts";
import {hotkey_feedback} from "../src/hotkeys/hotkey_feedback.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_channel} from "./fixtures/example_channel.ts";

const url = "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch";
const state = make_app_state({
    channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
});

// Runs what a browser does on its copy command, and returns the
// formats that were copied.
function stub_copy_command(): Map<string, string> {
    const copied = new Map<string, string>();
    Object.defineProperty(document, "execCommand", {
        configurable: true,
        value() {
            const event = new Event("copy", {bubbles: true, cancelable: true});
            const clipboard = {
                setData(type: string, data: string) {
                    copied.set(type, data);
                },
            };
            Object.defineProperty(event, "clipboardData", {value: clipboard});
            document.dispatchEvent(event);
            return true;
        },
    });
    return copied;
}

afterEach(() => {
    Reflect.deleteProperty(document, "execCommand");
    vi.unstubAllGlobals();
});

it("names a link to a channel, a topic and a message", async () => {
    const copied = stub_copy_command();
    await copy_conversation_link(state, url, {channel_id: 9});
    expect(copied.get("text/x-gfm")).toBe(`[#Denmark](${url})`);
    await copy_conversation_link(state, url, {channel_id: 9, topic: "lunch & dinner"});
    expect(Object.fromEntries(copied)).toEqual({
        "text/plain": url,
        "text/html": `<a href="${url}">#Denmark &gt; lunch &amp; dinner</a>`,
        "text/x-gfm": `[#Denmark > lunch &amp; dinner](${url})`,
    });
    await copy_conversation_link(state, url, {channel_id: 9, topic: "", message_id: 30});
    expect(copied.get("text/x-gfm")).toBe(`[#Denmark > general chat @ 💬](${url})`);
});

it("copies only the link of what has no name", async () => {
    const copied = stub_copy_command();
    // A direct message, and a channel that the client does not know.
    await copy_conversation_link(state, url, undefined);
    expect(Object.fromEntries(copied)).toEqual({"text/plain": url});
    copied.clear();
    await copy_conversation_link(state, url, {channel_id: 99, topic: "lunch"});
    expect(Object.fromEntries(copied)).toEqual({"text/plain": url});
});

it("copies the link where the browser has no copy command", async () => {
    const write_text = vi.fn(async () => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {clipboard: {writeText: write_text}});
    await copy_conversation_link(state, url, {channel_id: 9});
    expect(write_text).toHaveBeenCalledExactlyOnceWith(url);
});

it("tells whether the link was copied", async () => {
    stub_copy_command();
    const notice = (): unknown => {
        flush();
        return hotkey_feedback(state).current();
    };
    await copy_conversation_link(state, url, {channel_id: 9});
    expect(notice()).toEqual({kind: "done", text: "Copied!"});
    await copy_conversation_link(state, url, {channel_id: 9}, "Message link copied!");
    expect(notice()).toEqual({kind: "done", text: "Message link copied!"});
    Reflect.deleteProperty(document, "execCommand");
    vi.stubGlobal("navigator", {
        clipboard: {
            async writeText() {
                await Promise.reject(new Error("denied"));
            },
        },
    });
    await copy_conversation_link(state, url, {channel_id: 9});
    expect(notice()).toEqual({kind: "failed", text: "Could not copy the link."});
});
