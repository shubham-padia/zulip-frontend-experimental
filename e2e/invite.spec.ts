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
    // The development server compiles the dialogs' code when a page
    // first asks for it, which can take several seconds.
    await expect(dialog).toBeVisible({timeout: 30_000});
    const created: {id: number; is_multiuse: boolean}[] = [];
    try {
        const emails = dialog.getByRole("combobox", {
            name: "Emails (one on each line or comma-separated)",
        });
        await emails.fill("not an email");
        await emails.press("Enter");
        await expect(emails).toHaveAttribute("aria-invalid", "true");
        await emails.fill(email);
        await emails.press("Enter");
        await expect(dialog.getByRole("list", {name: "Emails to invite"})).toHaveText(email);
        await expect(emails).toHaveValue("");

        // Guests join only the channels picked, from the channel pills.
        await dialog.getByLabel("Users join as").selectOption({label: "Guests"});
        const channels = dialog.getByRole("combobox", {name: "Add channels"});
        await channels.fill("Verona");
        await channels.press("Enter");
        await expect(
            dialog.getByRole("list", {name: "Channels they should join"}).getByRole("listitem"),
        ).toHaveText(["Verona"]);
        // The first Backspace focuses the pill, the next removes it.
        await channels.press("Backspace");
        await page.keyboard.press("Backspace");
        await expect(
            dialog.getByRole("list", {name: "Channels they should join"}).getByRole("listitem"),
        ).toHaveCount(0);
        await channels.fill("Denmark");
        await channels.press("Enter");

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
