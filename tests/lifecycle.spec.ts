import { test, expect } from "@playwright/test";
import { verifiedRemoval } from "../src/backend/telegram/removal";
import { example, render } from "../src/shared/automation/templates";
import type { Api } from "grammy";
const telegram = (ban: () => Promise<boolean>, status = "kicked") =>
  ({
    banChatMember: ban,
    getChatMember: async () => ({ status }),
  }) as unknown as Pick<Api, "banChatMember" | "getChatMember">;
test("Personalized values remain literal and cannot read other fields", () => {
  expect(
    render("{customer} {order} {secret} {constructor}", {
      ...example,
      customer: "{order}$&",
      secret: "no",
    }),
  ).toBe("{order}$& SW-123 — —");
});
test("A renewal before or during removal prevents a ban or queues repair", async () => {
  let calls = 0,
    repairs = 0;
  const api = telegram(async () => {
    calls++;
    return true;
  });
  await verifiedRemoval(api, -1, 2, async () => false);
  expect(calls).toBe(0);
  const result = await verifiedRemoval(
    api,
    -1,
    2,
    async () => calls === 0,
    async () => {
      repairs++;
    },
  );
  expect(result).toBe("kicked");
  expect(repairs).toBe(1);
});
test("Missing bot permissions and unconfirmed removal fail the job", async () => {
  const rejected = telegram(async () => {
    throw Error("403");
  });
  await expect(
    verifiedRemoval(rejected, -1, 2, async () => true),
  ).rejects.toThrow("403");
  await expect(
    verifiedRemoval(
      telegram(async () => true, "member"),
      -1,
      2,
      async () => true,
    ),
  ).rejects.toThrow("Unconfirmed");
});
test("Personal notification history requires authentication", async ({
  page,
}) => {
  await page.goto("/account/notifications");
  await expect(page).toHaveURL("/login?next=%2Faccount%2Fnotifications");
});
