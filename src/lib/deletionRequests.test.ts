import { describe, expect, it } from "vitest";
import { markDeletionRequestMatches, normalizeDeletionMobile } from "./deletionRequests";

describe("deletion request account matching", () => {
  it("normalizes country-code numbers to their last 10 digits", () => {
    expect(normalizeDeletionMobile("+91 98765-43210")).toBe("9876543210");
  });

  it("marks only mobiles found in the registered account results", () => {
    expect(markDeletionRequestMatches(
      [{ id: "known", mobile: "9876543210" }, { id: "unknown", mobile: "1234567890" }],
      [{ mobile: "919876543210" }],
    )).toEqual([
      { id: "known", mobile: "9876543210", registered: true },
      { id: "unknown", mobile: "1234567890", registered: false },
    ]);
  });
});