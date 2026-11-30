import { describe, expect, it } from "vitest";
import { parseDeletionRequestInput } from "../../supabase/functions/submit-deletion-request/request";

describe("public deletion request validation", () => {
  it("normalizes a country-code mobile to the registered 10-digit form", () => {
    expect(parseDeletionRequestInput({
      full_name: "A customer",
      mobile: "+91 9876543210",
      email: "",
      reason: "",
    })).toEqual({
      kind: "valid",
      request: { full_name: "A customer", mobile: "9876543210", email: null, reason: null },
    });
  });

  it("silently accepts the hidden bot field without creating a valid request", () => {
    expect(parseDeletionRequestInput({ company_website: "filled-by-bot" })).toEqual({ kind: "honeypot" });
  });

  it("rejects malformed or overlong mobile input", () => {
    expect(parseDeletionRequestInput({ full_name: "A", mobile: "12345" }).kind).toBe("invalid");
    expect(parseDeletionRequestInput({ full_name: "A", mobile: "1".repeat(14) }).kind).toBe("invalid");
  });

  it("rejects an invalid email instead of storing it", () => {
    expect(parseDeletionRequestInput({
      full_name: "A customer",
      mobile: "9876543210",
      email: "not-an-email",
    }).kind).toBe("invalid");
  });
});