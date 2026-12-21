export const policies = {
  terms: [
    "Terms and Conditions",
    "Before ordering, check the story, included episodes, price and access period shown at checkout. Save your order number for support.",
  ],
  privacy: [
    "Privacy Policy",
    "StoryWallah uses account and order information to manage access. Connecting Telegram links your Telegram identity to your account for invitations and membership checks.",
  ],
  refunds: [
    "Refund and Cancellation Policy",
    "Pending orders can be cancelled before starting payment. Full refunds revoke access for that purchase. Partial refunds retain access. Free orders have no amount to refund. Contact support for a billing review.",
  ],
  contact: [
    "Contact and Support",
    "Sign in to send a support request and read replies. Include your order number if relevant. Never send passwords, verification codes or payment card details.",
  ],
  access: [
    "Story access rules",
    "A purchase grants entry to the relevant private Telegram channels for the selected episodes and period. Check My Library for activation deadlines and expiry. Access may end when the period expires.",
  ],
  renewals: [
    "Duration and renewal",
    "The plan specifies a time limit or lifetime access. Renewals are initiated manually. Eligible active renewals preserve remaining time. Check the new expiry in My Library after renewal.",
  ],
  telegram: [
    "Telegram requirements",
    "Link your own Telegram account and request entry with the same account. Invitations are personal and expire. Forwarding an invitation does not transfer access.",
  ],
  ownership: [
    "Content and distribution",
    "A listening plan provides access to the listed stories. Do not assume that access includes permission to copy, republish or redistribute recordings.",
  ],
} as const;
export type Policy = keyof typeof policies;
export const policyKeys = Object.keys(policies) as Policy[];
export function isPolicy(key: unknown): key is Policy {
  return typeof key === "string" && Object.hasOwn(policies, key);
}
