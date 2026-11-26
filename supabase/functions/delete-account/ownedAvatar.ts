export const getOwnedAvatarObjectPath = (
  avatarUrl: string | null | undefined,
  supabaseUrl: string | null | undefined,
  userId: string,
): string | null => {
  if (!avatarUrl || !supabaseUrl || !userId) return null;

  try {
    const avatar = new URL(avatarUrl);
    const supabaseOrigin = new URL(supabaseUrl).origin;
    const marker = "/storage/v1/object/public/";
    if (avatar.origin !== supabaseOrigin || !avatar.pathname.includes(marker)) return null;

    const storedPath = decodeURIComponent(avatar.pathname.split(marker, 2)[1] ?? "");
    const slash = storedPath.indexOf("/");
    if (slash < 1 || storedPath.slice(0, slash) !== "products") return null;

    const objectPath = storedPath.slice(slash + 1);
    const segments = objectPath.split("/");
    if (segments.some((segment) => segment === "." || segment === "..")) return null;

    const isLegacyAvatar = objectPath.startsWith(`avatars/${userId}-`);
    const isUserFolderAvatar = objectPath.startsWith(`avatars/${userId}/`);
    return isLegacyAvatar || isUserFolderAvatar ? objectPath : null;
  } catch {
    return null;
  }
};