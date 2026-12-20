export const example = {
  customer: "Asha",
  story: "The Emperor",
  range: "1–30",
  duration: "1 month",
  expiry: "24 Jan 2027 14:00:00 UTC",
  remaining: "24 hours",
  order: "SW-123",
  amount: "INR 149.00",
  refund: "INR 49.00",
  message: "A new chapter is available.",
};
export function render(template: string, values: Record<string, unknown>) {
  return template
    .replace(/\{([a-z_]+)\}/g, (_, key: string) =>
      Object.hasOwn(example, key) &&
      Object.hasOwn(values, key) &&
      values[key] != null
        ? String(values[key])
        : "—",
    )
    .slice(0, 3500);
}
