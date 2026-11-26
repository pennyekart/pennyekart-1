import { getOwnedAvatarObjectPath } from "./ownedAvatar.ts";

const SUPABASE_URL = "https://project.supabase.co";

Deno.test("account deletion accepts only the caller's own product avatar", () => {
  const path = getOwnedAvatarObjectPath(
    "https://project.supabase.co/storage/v1/object/public/products/avatars/user-1-123.webp",
    SUPABASE_URL,
    "user-1",
  );
  if (path !== "avatars/user-1-123.webp") throw new Error("The caller's avatar should be deletable");
});

Deno.test("account deletion rejects another user's avatar and other buckets", () => {
  const otherUser = getOwnedAvatarObjectPath(
    "https://project.supabase.co/storage/v1/object/public/products/avatars/user-2-123.webp",
    SUPABASE_URL,
    "user-1",
  );
  const otherBucket = getOwnedAvatarObjectPath(
    "https://project.supabase.co/storage/v1/object/public/banners/avatars/user-1-123.webp",
    SUPABASE_URL,
    "user-1",
  );
  if (otherUser !== null || otherBucket !== null) throw new Error("Non-owned files must not be deletable");
});

Deno.test("account deletion rejects files hosted outside this Supabase project", () => {
  const path = getOwnedAvatarObjectPath(
    "https://attacker.example/storage/v1/object/public/products/avatars/user-1-123.webp",
    SUPABASE_URL,
    "user-1",
  );
  if (path !== null) throw new Error("External URLs must not be passed to storage removal");
});