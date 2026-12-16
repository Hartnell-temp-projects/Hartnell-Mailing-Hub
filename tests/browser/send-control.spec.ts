import { expect, Page, test } from "@playwright/test";

async function mockAuthenticatedApp(page: Page) {
  await page.route(/\/api\/auth\/session(?:\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        user: { email: "tester@hartnell.edu", name: "Test User", subject: "test-user" },
      }),
    })
  );

  await page.route(/\/api\/email-templates(?:\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ templates: [], errors: [] }),
    })
  );

  await page.route(/\/api\/email-schedules(?:\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ schedules: [] }),
    })
  );
}

test.describe("send controls", () => {
  test("pauses between batches and resumes only the remaining recipients", async ({ page }) => {
    let sendCalls = 0;

    await mockAuthenticatedApp(page);
    await page.route(/\/api\/send-email(?:\?.*)?$/, async (route) => {
      sendCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 400));

      const requestBody = route.request().postDataJSON() as {
        bcc?: string[];
      };

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          message: "email sent",
          sentRecipients: requestBody.bcc ?? [],
          failedRecipients: [],
          failureReasons: {},
        }),
      });
    });

    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Start from scratch/ }).click();

    const toInput = page.getByPlaceholder("recipient@college.edu");
    await toInput.fill("kraj@student.hartnell.edu");
    await toInput.press("Enter");

    await page.getByRole("button", { name: /Add CC \/ BCC/ }).click();
    const bccRecipients = Array.from(
      { length: 100 },
      (_, index) => `pause-test-${index + 1}@example.com`
    ).join(",");
    const bccInput = page.getByPlaceholder("bcc@college.edu");
    await bccInput.fill(bccRecipients);
    await bccInput.press("Enter");

    await page.getByRole("textbox", { name: "SUBJECT *" }).fill("Pause test");
    await page.locator('#body-editor [contenteditable="true"]').fill("Pause and resume test");

    await page.getByRole("button", { name: "Send Email" }).click();
    await expect(page.getByRole("button", { name: "Pause sending" })).toBeVisible();
    await expect(page.getByText("Sending batch 1/3", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Pause sending" }).click();
    await expect(page.getByText("Sending paused.")).toBeVisible();
    expect(sendCalls).toBe(1);

    await page.getByRole("button", { name: "Resume sending" }).click();
    await expect(page.getByText("Email sent successfully in 2 batches.")).toBeVisible();
    expect(sendCalls).toBe(3);
  });
});
