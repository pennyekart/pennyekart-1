import { buildProductUrl } from "./productUrl.ts";

Deno.test("product preview URLs ignore caller-supplied external origins", () => {
  const actual = buildProductUrl("product-123", "SAVE 10", "https://attacker.example");
  const expected = "https://www.pennyekart.com/product/product-123?coupon=SAVE%2010";
  if (actual !== expected) throw new Error(`Expected ${expected}, received ${actual}`);
});

Deno.test("product preview URLs stay on Pennyekart when the apex is requested", () => {
  const actual = buildProductUrl("product-123", null, "https://pennyekart.com");
  const expected = "https://www.pennyekart.com/product/product-123";
  if (actual !== expected) throw new Error(`Expected ${expected}, received ${actual}`);
});