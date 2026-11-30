import { adminClient, corsHeaders, json } from "../_shared/auth.ts";
import { parseDeletionRequestInput } from "./request.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 12_000) return json({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Enter your details and try again." }, 400);
  }

  const parsed = parseDeletionRequestInput(body);
  if (parsed.kind === "honeypot") return json({ accepted: true });
  if (parsed.kind === "invalid") return json({ error: parsed.message }, 400);

  const admin = adminClient();
  const { data: registered, error: lookupError } = await admin.rpc(
    "is_registered_deletion_mobile",
    { _mobile: parsed.request.mobile },
  );
  if (lookupError) return json({ error: "Could not send your request. Please try again." }, 500);

  // Keep the response identical for registered and unregistered numbers to prevent account discovery.
  if (!registered) return json({ accepted: true });

  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { data: recent, error: recentError } = await admin
    .from("account_deletion_requests")
    .select("id")
    .eq("mobile", parsed.request.mobile)
    .in("status", ["pending", "processing"])
    .gte("created_at", since)
    .limit(1)
    .maybeSingle();
  if (recentError) return json({ error: "Could not send your request. Please try again." }, 500);
  if (recent) return json({ accepted: true });

  const { error: insertError } = await admin.from("account_deletion_requests").insert(parsed.request);
  if (insertError) return json({ error: "Could not send your request. Please try again." }, 500);

  return json({ accepted: true });
});