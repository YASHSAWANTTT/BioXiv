import "server-only";

/**
 * Clerk is optional. Feed, paper pages, and chat all work without it. When the
 * publishable/secret keys are absent we treat every request as signed-out
 * instead of letting Clerk throw.
 */
export const clerkEnabled =
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
  !!process.env.CLERK_SECRET_KEY;

export async function getUserId(): Promise<string | null> {
  if (!clerkEnabled) return null;
  try {
    const { auth } = await import("@clerk/nextjs/server");
    const { userId } = await auth();
    return userId ?? null;
  } catch {
    return null;
  }
}
