import { parseCouponLookupBody } from "./request.ts";

Deno.test("coupon lookup trims and accepts a valid code", () => {
  const parsed = parseCouponLookupBody({ code: "  PENNY-1234  " });
  if (!parsed || parsed.code !== "PENNY-1234") {
    throw new Error("Valid coupon codes should be normalized");
  }
});

Deno.test("coupon lookup rejects empty and oversized codes", () => {
  if (parseCouponLookupBody({ code: "   " }) !== null) {
    throw new Error("Empty codes should be rejected");
  }
  if (parseCouponLookupBody({ code: "A".repeat(65) }) !== null) {
    throw new Error("Oversized codes should be rejected");
  }
});