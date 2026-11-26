import { z } from "npm:zod@3.24.2";

export const CouponLookupBodySchema = z.object({
  code: z.string().trim().min(1).max(64),
});