import "server-only";
import { notFound, redirect } from "next/navigation";
import { clerkEnabled, getUserId } from "@/lib/auth";

function adminAllowlist(): Set<string> {
  const raw = process.env.ADMIN_USER_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

export function isAdmin(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return adminAllowlist().has(userId);
}

/**
 * Require signed-in admin. Non-admins get 404 (path not advertised).
 * Unauthenticated users with an allowlist configured are sent to sign-in.
 */
export async function requireAdmin(): Promise<string> {
  if (!clerkEnabled || adminAllowlist().size === 0) {
    notFound();
  }

  const userId = await getUserId();
  if (!userId) {
    redirect("/sign-in");
  }
  if (!isAdmin(userId)) {
    notFound();
  }
  return userId;
}

export async function currentUserIsAdmin(): Promise<boolean> {
  if (!clerkEnabled) return false;
  const userId = await getUserId();
  return isAdmin(userId);
}
