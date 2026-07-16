import Link from "next/link";
import { clerkEnabled, getUserId } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { ThemeToggle } from "@/components/ThemeToggle";

export async function Header() {
  const userId = clerkEnabled ? await getUserId() : null;
  const showAdmin = isAdmin(userId);

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-background/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5">
        <Link
          href="/"
          className="flex items-center gap-2.5 transition active:scale-95"
        >
          <span className="text-[17px] font-semibold tracking-apple">
            BioXiv
          </span>
        </Link>

        <nav className="flex items-center gap-5 text-[14px]">
          <Link
            href="/"
            className="text-muted transition-colors hover:text-foreground"
          >
            Feed
          </Link>
          {showAdmin && (
            <Link
              href="/admin"
              className="text-muted transition-colors hover:text-foreground"
            >
              Admin
            </Link>
          )}
          <ThemeToggle />
          <AuthArea />
        </nav>
      </div>
    </header>
  );
}

async function AuthArea() {
  if (!clerkEnabled) {
    return (
      <span
        className="text-[13px] text-muted/70"
        title="Set Clerk keys in .env.local to enable accounts"
      >
        sign-in disabled
      </span>
    );
  }

  const {
    SignedIn,
    SignedOut,
    SignInButton,
    SignUpButton,
    UserButton,
  } = await import("@clerk/nextjs");

  return (
    <>
      <SignedOut>
        <SignInButton mode="modal">
          <button className="text-muted transition-colors hover:text-foreground">
            Sign in
          </button>
        </SignInButton>
        <SignUpButton mode="modal">
          <button className="rounded-full bg-accent px-4 py-1.5 text-[14px] font-normal text-accent-contrast transition active:scale-95">
            Sign up
          </button>
        </SignUpButton>
      </SignedOut>
      <SignedIn>
        <Link
          href="/profile"
          className="text-muted transition-colors hover:text-foreground"
        >
          Saved
        </Link>
        <Link
          href="/settings"
          className="text-muted transition-colors hover:text-foreground"
        >
          Settings
        </Link>
        <UserButton afterSignOutUrl="/" />
      </SignedIn>
    </>
  );
}
