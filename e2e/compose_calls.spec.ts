import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

// The dev realm uses Jitsi, the default provider, whose links the
// client makes without asking the server.
test("inserts Jitsi video and voice call links at the cursor", async ({page, me}) => {
    const topic = unique_topic("calls");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await page
        .getByRole("button", {name: `Message #${CHANNEL} > ${topic}`})
        .click({timeout: 30_000});

    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Let's talk");
    await page.getByRole("button", {name: "Add to message"}).click();
    await page.getByRole("menuitem", {name: "Add video call"}).click();
    await expect(textarea).toHaveValue(
        /^Let's talk\n\[Join video call\.\]\(https:\/\/meet\.jit\.si\/\d{15}#config\.startWithVideoMuted=false\)\n$/,
    );
    await expect(textarea).toBeFocused();

    await textarea.fill("");
    await page.getByRole("button", {name: "Add to message"}).click();
    await page.getByRole("menuitem", {name: "Add voice call"}).click();
    await expect(textarea).toHaveValue(
        /^\[Join voice call\.\]\(https:\/\/meet\.jit\.si\/\d{15}#config\.startWithVideoMuted=true\)\n$/,
    );
});
