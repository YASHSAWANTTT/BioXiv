import { NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

const clerkEnabled =
  !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
  !!process.env.CLERK_SECRET_KEY;

// This app is public by design: the feed, paper pages, search, and chat all
// work signed-out. We do NOT protect any routes — bookmarking prompts sign-in
// in-app, and /profile handles the signed-out case itself. clerkMiddleware()
// still runs (with no protection callback) so auth() context and the Clerk
// dev-browser handshake work. When Clerk isn't configured, fall through.
export default clerkEnabled ? clerkMiddleware() : () => NextResponse.next();

export const config = {
  matcher: [
    // Skip Next internals and static files; run on everything else + APIs.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
