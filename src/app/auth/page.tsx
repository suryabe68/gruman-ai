"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import {
  requestRegistrationCode,
  completeRegistration,
  safeAuthRedirect,
} from "@/lib/auth/auth-client";
import {
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  Mail,
  ArrowRight,
  Image as ImageIcon,
  Video,
  AudioLines,
} from "lucide-react";

function AuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = safeAuthRedirect(
    searchParams.get("redirect")
  );

  const {
    user,
    isDemoMode,
    serverSession,
    authLoading,
    login,
    googleLogin,
    signInWithGoogle,
    signInWithEmail,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [otp, setOtp] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [step, setStep] =
    useState<"email" | "otp">("email");

  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (isDemoMode && user) {
      router.replace(redirectTarget);
    }
  }, [user, isDemoMode, router, redirectTarget]);

  const handleGoogleLogin = async () => {
    if (busy || authLoading) return;

    if (isDemoMode) {
      signInWithGoogle();
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      await googleLogin(redirectTarget);
    } catch {
      setMessage("Google sign-in is currently unavailable.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (busy || authLoading || !email.trim()) return;

    setMessage("");

    if (isDemoMode) {
      signInWithEmail(email.trim());
      return;
    }

    setBusy(true);

    try {
      if (!registering) {
        await login(email, password);
        setPassword("");
        setMessage("Session verified. Workspace integration is pending.");
      } else if (step === "email") {
        const id = await requestRegistrationCode(email);
        setChallengeId(id);
        setStep("otp");
        setMessage("If eligible, a verification code will be sent.");
      } else {
        await completeRegistration({
          email,
          fullName,
          password,
          challengeId,
          otp,
        });

        setRegistering(false);
        setStep("email");
        setChallengeId("");
        setOtp("");
        setPassword("");
        setMessage("Registration completed. Please sign in.");
      }
    } catch {
      setMessage("Unable to complete the request. Please try again later.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* LEFT PANEL: SIGN-IN GATE */}
      <div className="relative flex w-full flex-col justify-between border-r border-[#DDCAAF]/12 bg-[#060608] p-8 lg:w-[480px] lg:shrink-0 lg:p-12">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs text-neutral-400 transition hover:text-[#1393CB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>

          <div className="mt-8 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1393CB]/40 bg-[#1393CB]/10">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 6L12 12L4 18M20 6L12 12L20 18"
                  stroke="#1393CB"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <p className="font-display text-xl font-bold tracking-widest text-white uppercase">
                GRUMAN <span className="text-[#1393CB]">AI</span>
              </p>
              <p className="text-[11px] text-[#DDCAAF]">Multimodal Creative Cockpit</p>
            </div>
          </div>
        </div>

        {/* Center Sign-In Form */}
        <div className="my-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#6D2C15] bg-[#6D2C15]/30 px-3 py-1 text-[11px] font-semibold text-[#DDCAAF]">
            <Sparkles className="h-3.5 w-3.5 text-[#1393CB]" />
            Includes 1 Complimentary Sample Image
          </div>

          <h1 className="text-3xl font-bold tracking-wide text-white uppercase">
            Enter the Studio
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
            Sign in to unlock your workspace, claim your 1 free high-res image sample, and manage your @reference vault.
          </p>

          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={handleGoogleLogin}
              disabled={busy || authLoading}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-[#DDCAAF]/25 bg-white px-4 py-3 text-xs font-bold text-black transition hover:bg-[#DDCAAF]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            {isDemoMode ? "Open Google Demo" : "Continue with Google"}
          </button>

          <div className="my-5 flex items-center gap-3">
            <span className="h-[1px] flex-1 bg-[#DDCAAF]/12" />
            <span className="font-mono text-[10px] text-neutral-500 uppercase">or email</span>
            <span className="h-[1px] flex-1 bg-[#DDCAAF]/12" />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-[#DDCAAF]">
                Work or Creator Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-neutral-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                    disabled={busy || step === "otp"}
                    autoComplete="email"
                    maxLength={254}
                  placeholder="name@studio.com"
                  className="w-full rounded-xl border border-[#DDCAAF]/15 bg-[#0D0D12] py-2.5 pr-4 pl-10 text-xs text-white placeholder-neutral-600 focus:border-[#1393CB] focus:outline-none"
                />
              </div>
            </div>

            {!isDemoMode && registering && (
              <div>
                <label htmlFor="fullName"
                  className="mb-1.5 block text-[11px] font-semibold text-[#DDCAAF]">
                  Full Name
                </label>
                <input
                  id="fullName"
                  required
                  maxLength={200}
                  autoComplete="name"
                  value={fullName}
                  disabled={busy}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[#DDCAAF]/15 bg-[#0D0D12] px-4 py-2.5 text-xs text-white focus:border-[#1393CB] focus:outline-none"
                />
              </div>
            )}

            {!isDemoMode && (
              <div>
                <label htmlFor="password"
                  className="mb-1.5 block text-[11px] font-semibold text-[#DDCAAF]">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={registering ? 15 : 1}
                  maxLength={1024}
                  autoComplete={registering ? "new-password" : "current-password"}
                  value={password}
                  disabled={busy}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#DDCAAF]/15 bg-[#0D0D12] px-4 py-2.5 text-xs text-white focus:border-[#1393CB] focus:outline-none"
                />
              </div>
            )}

            {!isDemoMode && step === "otp" && (
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-[#1393CB]">
                  Enter 6-Digit Verification Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  disabled={busy}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="font-mono w-full rounded-xl border border-[#1393CB]/50 bg-[#0D0D12] px-4 py-2.5 text-center text-sm tracking-[0.4em] text-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy || authLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1393CB] py-3 text-xs font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.35)] transition hover:bg-[#1aa7e5]"
            >
              {busy
                ? "Please wait..."
                : isDemoMode
                  ? "Enter Demo Workspace"
                  : registering
                    ? step === "email"
                      ? "Send Verification Code"
                      : "Verify & Create Account"
                    : "Sign In"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>

            {!isDemoMode && (
              <button
                type="button"
                disabled={busy || authLoading}
                onClick={() => {
                  setRegistering(!registering);
                  setStep("email");
                  setChallengeId("");
                  setOtp("");
                  setPassword("");
                  setMessage("");
                }}
                className="mt-4 text-xs text-[#1393CB] hover:underline"
              >
                {registering
                  ? "Already registered? Sign in"
                  : "New creator? Create an account"}
              </button>
            )}

            {isDemoMode && (
              <p className="mt-3 text-xs text-[#DDCAAF]">
                Demo preview only. No real account or payment.
              </p>
            )}

            {(message || serverSession) && (
              <p role="status"
                className="mt-3 text-xs leading-relaxed text-[#DDCAAF]">
                {message || "Server session verified. Workspace integration is pending."}
              </p>
            )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#DDCAAF]/10 bg-[#0A0A0E] p-3.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1393CB]" />
          <p className="text-[11px] leading-relaxed text-neutral-400">
            Zero-spam studio access. 1 complimentary image generation is credited immediately upon verification.
          </p>
        </div>
      </div>

      {/* RIGHT PANEL: CINEMA SHOWCASE STAGE */}
      <div
        className="relative hidden flex-1 flex-col justify-between overflow-hidden p-12 lg:flex"
        style={{
          background:
            "radial-gradient(110% 80% at 50% 10%, rgba(19, 147, 203, 0.28) 0%, rgba(109, 44, 21, 0.28) 45%, #030305 100%)",
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.10]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(19, 147, 203, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(221, 202, 175, 0.35) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <span className="font-mono rounded-md border border-[#DDCAAF]/20 bg-black/60 px-3 py-1 text-[11px] text-[#DDCAAF] backdrop-blur-md">
            6 MULTIMODAL ENGINES • 4K CINEMA
          </span>
        </div>

        <div className="relative z-10 mx-auto max-w-xl">
          <div className="overflow-hidden rounded-3xl border border-[#DDCAAF]/20 bg-[#0A0A0E]/90 p-4 shadow-[0_30px_90px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <div className="relative aspect-[16/9] overflow-hidden rounded-2xl">
              <img
                src="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1000&auto=format&fit=crop"
                alt="GRUMAN Cinema Render"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <span className="font-mono rounded bg-[#1393CB] px-2 py-0.5 text-[10px] font-bold text-black">
                  GRUMAN 4.0 ENGINE
                </span>
                <p className="mt-1.5 text-sm font-semibold text-white">
                  “Anamorphic dusk horizon, volumetric golden mist, 60fps”
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="flex items-center gap-2 rounded-xl border border-[#DDCAAF]/10 bg-black/70 p-2.5">
                <ImageIcon className="h-4 w-4 text-[#1393CB]" />
                <span className="text-[11px] font-medium text-neutral-300">Flux.1 Pro Image</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[#DDCAAF]/10 bg-black/70 p-2.5">
                <Video className="h-4 w-4 text-[#DDCAAF]" />
                <span className="text-[11px] font-medium text-neutral-300">Kling 1.6 Motion</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[#DDCAAF]/10 bg-black/70 p-2.5">
                <AudioLines className="h-4 w-4 text-[#1393CB]" />
                <span className="text-[11px] font-medium text-neutral-300">Spatial Audio</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-center">
          <p className="font-display text-2xl font-bold tracking-wider text-[#DDCAAF] uppercase">
            You call the shots
          </p>
        </div>
      </div>
    </div>
  );
}

export default function GrumanAuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      <AuthContent />
    </Suspense>
  );
}