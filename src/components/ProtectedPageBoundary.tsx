
"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

type ProtectedPath =
  | "/workspace"
  | "/studio"
  | "/assets";

interface Props {
  children: ReactNode;
  redirectPath: ProtectedPath;
}

export default function ProtectedPageBoundary({
  children,
  redirectPath,
}: Props) {
  const router = useRouter();

  const {
    user,
    isDemoMode,
    authLoading,
    authError,
    signOut,
  } = useAuth();

  useEffect(() => {
    if (
      isDemoMode &&
      !authLoading &&
      !user
    ) {
      router.replace(
        `/auth?redirect=${redirectPath}`,
      );
    }
  }, [
    router,
    isDemoMode,
    authLoading,
    user,
    redirectPath,
  ]);

  if (authLoading) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center">
        <p role="status" className="text-sm text-white/60">
          Verifying access...
        </p>
      </main>
    );
  }

  if (!isDemoMode) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center p-6">
        <section className="max-w-md text-center space-y-5">
          <h1 className="text-2xl font-semibold">
            Workspace access unavailable
          </h1>

          <p className="text-sm text-white/60">
            Secure workspace integration is not yet enabled.
          </p>

          {authError && (
            <p role="alert" className="text-sm text-red-400">
              {authError}
            </p>
          )}

          <button
            type="button"
            onClick={signOut}
            className="rounded-lg bg-white/10 px-5 py-3 text-sm"
          >
            Clear server session
          </button>

          <button
            type="button"
            onClick={() => router.replace("/auth")}
            className="rounded-lg bg-[#1393CB] px-5 py-3 text-sm"
          >
            Back to sign in
          </button>
        </section>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center">
        <p role="status" className="text-sm text-white/60">
          Redirecting to sign in...
        </p>
      </main>
    );
  }

  return <>{children}</>;
}
