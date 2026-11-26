import { adminClient, corsHeaders, getUserId, json } from "../_shared/auth.ts";
import { CouponLookupBodySchema } from "./request.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const userId = await getUserId(req);
  if (!userId) return json({ error: "Sign in to check this coupon." }, 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const parsed = CouponLookupBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: "Enter a valid coupon code." }, 400);

  const admin = adminClient();
  const { data: collab, error: collabError } = await admin
    .from("penny_prime_collabs")
    .select("id, coupon_id")
    .eq("collab_code", parsed.data.code)
    .maybeSingle();

  if (collabError) return json({ error: "Unable to check this coupon right now." }, 500);
  if (!collab) return json({ error: "Coupon code not found." }, 404);

  const { data: coupon, error: couponError } = await admin
    .from("penny_prime_coupons")
    .select("id, product_id, customer_discount_type, customer_discount_value")
    .eq("id", collab.coupon_id)
    .eq("is_active", true)
    .maybeSingle();

  if (couponError) return json({ error: "Unable to check this coupon right now." }, 500);
  if (!coupon) return json({ error: "Coupon code not found." }, 404);

  return json({
    collab_id: collab.id,
    coupon_id: coupon.id,
    product_id: coupon.product_id,
    customer_discount_type: coupon.customer_discount_type,
    customer_discount_value: coupon.customer_discount_value,
  });
});