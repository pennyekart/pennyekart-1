export interface CouponLookupBody {
  code: string;
}

export const parseCouponLookupBody = (input: unknown): CouponLookupBody | null => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const code = (input as Record<string, unknown>).code;
  if (typeof code !== "string") return null;

  const normalizedCode = code.trim();
  if (normalizedCode.length < 1 || normalizedCode.length > 64) return null;
  return { code: normalizedCode };
};