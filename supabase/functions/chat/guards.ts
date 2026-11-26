export interface ClientChatMessage {
  role: "user" | "assistant";
  content: string;
}

const MAX_MESSAGES = 40;
const MAX_CONTENT_LENGTH = 6000;
const PAYMENT_TABLES = new Set(["program_registrations", "old_payments"]);

export const normalizeClientMessages = (input: unknown): ClientChatMessage[] | null => {
  if (!Array.isArray(input) || input.length > MAX_MESSAGES) return null;
  const sanitized: ClientChatMessage[] = [];

  for (const entry of input) {
    if (!entry || typeof entry !== "object") return null;
    const record = entry as Record<string, unknown>;
    if (record.role !== "user" && record.role !== "assistant") return null;
    if (typeof record.content !== "string" || record.content.length > MAX_CONTENT_LENGTH) return null;
    sanitized.push({ role: record.role, content: record.content });
  }

  return sanitized;
};

const normalizeMobile = (raw: unknown): string => {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length > 10) digits = digits.slice(2);
  digits = digits.replace(/^0+/, "");
  if (digits.length > 10) digits = digits.slice(-10);
  return digits;
};

export const canReadPaymentForMobile = (
  userId: string | null,
  profileMobile: string | null,
  requestedMobile: string,
): boolean => {
  const profile = normalizeMobile(profileMobile);
  return Boolean(userId && profile.length === 10 && normalizeMobile(requestedMobile) === profile);
};

export const isRestrictedPaymentTable = (table: unknown): boolean =>
  typeof table === "string" && PAYMENT_TABLES.has(table.trim().toLowerCase());