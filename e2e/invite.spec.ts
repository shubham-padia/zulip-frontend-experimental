import {expect, test} from "./fixtures.ts";
import {get_invites, revoke_invite} from "./zulip_api.ts";

// Iago is an administrator, who may invite users by email and with
// links.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

function unique(prefix: string): string {
    return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

test("invites a user by email and creates an invitation link", async ({page, me}) => {
    const email = `${unique("e2e-invite-")}@zulip.com`;
    await page.goto("/#invite");
    const dialog = page.getByRole("dialog", {name: "Invite users to organization"});
    await expect(dialog).toBeVisible();
    const created: {id: number; is_multiuse: boolean}[] = [];
    try {
        await dialog.getByLabel("Emails (one on each line or comma-separated)").fill(email);
        await dialog.getByRole("button", {name: "Invite", exact: true}).click();
        await expect(dialog.getByRole("status")).toHaveText("User invited successfully.");
        const invite = (await get_invites(me)).find((pending) => pending.email === email);
        expect(invite).toBeDefined();
        created.push(invite!);

        const links_before = new Set(
            (await get_invites(me))
                .filter((pending) => pending.is_multiuse)
                .map((pending) => pending.id),
        );
        await dialog.getByRole("tab", {name: "Invitation link"}).click();
        await dialog.getByRole("button", {name: "Create link"}).click();
        await expect(dialog.locator(".invite-link")).toHaveText(/\/join\/\w+\/$/);
        created.push(
            ...(await get_invites(me)).filter(
                (pending) => pending.is_multiuse && !links_before.has(pending.id),
            ),
        );

        await dialog.getByRole("button", {name: "Close"}).first().click();
        await expect(dialog).toBeHidden();
        await expect(page).not.toHaveURL(/#invite/);
    } finally {
        for (const invite of created) {
            await revoke_invite(me, invite);
        }
    }
});
