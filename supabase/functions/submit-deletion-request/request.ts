export type DeletionRequest = {
  full_name: string;
  mobile: string;
  email: string | null;
  reason: string | null;
};

export type ParsedDeletionRequest =
  | { kind: "honeypot" }
  | { kind: "invalid"; message: string }
  | { kind: "valid"; request: DeletionRequest };

export function parseDeletionRequestInput(input: unknown): ParsedDeletionRequest {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { kind: "invalid", message: "Enter your details and try again." };
  }

  const body = input as Record<string, unknown>;
  if (typeof body.company_website === "string" && body.company_website.trim()) {
    return { kind: "honeypot" };
  }

  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const rawMobile = typeof body.mobile === "string" ? body.mobile : "";
  const mobileDigits = rawMobile.replace(/\D/g, "");
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!fullName || fullName.length > 100) {
    return { kind: "invalid", message: "Enter a name of up to 100 characters." };
  }
  if (mobileDigits.length < 10 || mobileDigits.length > 13) {
    return { kind: "invalid", message: "Enter a valid 10-digit registered mobile number." };
  }
  if (email.length > 255 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { kind: "invalid", message: "Enter a valid email address." };
  }
  if (reason.length > 1000) {
    return { kind: "invalid", message: "Keep the reason under 1,000 characters." };
  }

  return {
    kind: "valid",
    request: {
      full_name: fullName,
      mobile: mobileDigits.slice(-10),
      email: email || null,
      reason: reason || null,
    },
  };
}