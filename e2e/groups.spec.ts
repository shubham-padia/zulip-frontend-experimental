import {expect, test, unique_name} from "./fixtures.ts";
import {deactivate_user_group, get_user_group} from "./zulip_api.ts";

// Iago is an administrator, who may create user groups.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

test("creates a user group, leaves it and joins it again", async ({page, me}) => {
    const name = unique_name("e2e-group-");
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

        // One field finds the members and adds others.
        await overlay.getByRole("link", {name: "Members"}).click();
        const field = overlay.getByRole("textbox", {name: "Find or add somebody"});
        await field.fill("othello");
        await expect(overlay.getByText("Nobody in the group is called “othello”.")).toBeVisible();
        await field.press("Enter");
        const added = overlay.getByRole("list", {name: "Added just now"});
        await expect(added.getByRole("listitem")).toContainText("Othello");
        await expect(field).toBeFocused();
        expect((await get_user_group(me, name)).members).toHaveLength(2);
        await added.getByRole("button", {name: "Undo Othello"}).click();
        await expect(added).toHaveCount(0);
        expect((await get_user_group(me, name)).members).toEqual([me.user_id]);
        await field.fill("");
        const members = overlay.getByRole("list", {name: "Members"});
        await members.getByRole("button", {name: "Remove Iago"}).click();
        await expect(members.getByText("Removed")).toBeVisible();
        await members.getByRole("button", {name: "Undo Iago"}).click();
        await expect(members.getByRole("button", {name: "Remove Iago"})).toBeVisible();
        expect((await get_user_group(me, name)).members).toEqual([me.user_id]);

        // Esc goes back to the view behind the overlay.
        await page.keyboard.press("Escape");
        await expect(overlay).toBeHidden();
        await expect(page).not.toHaveURL(/#groups/);
    } finally {
        await deactivate_user_group(me, group.id);
    }
});
