import { CouponLookupBodySchema } from "./request.ts";

Deno.test("coupon lookup trims and accepts a valid code", () => {
  const parsed = CouponLookupBodySchema.safeParse({ code: "  PENNY-1234  " });
  if (!parsed.success || parsed.data.code !== "PENNY-1234") {
    throw new Error("Valid coupon codes should be normalized");
  }
});

Deno.test("coupon lookup rejects empty and oversized codes", () => {
  if (CouponLookupBodySchema.safeParse({ code: "   " }).success) {
    throw new Error("Empty codes should be rejected");
  }
  if (CouponLookupBodySchema.safeParse({ code: "A".repeat(65) }).success) {
    throw new Error("Oversized codes should be rejected");
  }
});