import {expect, test} from "./fixtures.ts";
import {deactivate_user_group, get_user_group} from "./zulip_api.ts";

// Iago is an administrator, who may create user groups.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

function unique(prefix: string): string {
    return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

test("creates a user group, leaves it and joins it again", async ({page, me}) => {
    const name = unique("e2e-group-");
    await page.goto("/#feed");
    await page.getByRole("button", {name: "Main menu"}).click();
    await page.getByRole("menuitem", {name: "Group settings"}).click();
    const overlay = page.getByRole("dialog", {name: "User groups"});
    await expect(overlay).toBeVisible();
    await expect(page).toHaveURL(/#groups\/your$/);

    await overlay.getByRole("link", {name: "Create user group"}).click();
    const form = page.getByRole("dialog", {name: "Create user group"});
    await form.getByLabel("User group name").fill(name);
    await form.getByLabel("User group description").fill("Made by the end-to-end tests.");
    await form.getByRole("button", {name: "Continue to add members"}).click();
    await form.getByRole("button", {name: "Create", exact: true}).click();

    // It opens the new group, with Iago as its member.
    await expect(page).toHaveURL(/#groups\/\d+\/e2e-group-/);
    const group = await get_user_group(me, name);
    try {
        expect(group.members).toContain(me.user_id);
        await overlay.getByRole("button", {name: "Leave group", exact: true}).click();
        await expect(overlay.getByRole("button", {name: "Join group", exact: true})).toBeEnabled();
        expect((await get_user_group(me, name)).members).not.toContain(me.user_id);
        await overlay.getByRole("button", {name: "Join group", exact: true}).click();
        await expect(overlay.getByRole("button", {name: "Leave group", exact: true})).toBeEnabled();

        // Esc goes back to the view behind the overlay.
        await page.keyboard.press("Escape");
        await expect(overlay).toBeHidden();
        await expect(page).not.toHaveURL(/#groups/);
    } finally {
        await deactivate_user_group(me, group.id);
    }
});
