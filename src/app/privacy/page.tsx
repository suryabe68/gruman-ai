import React from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#050508] text-white">
      <div className="mx-auto max-w-4xl px-6 py-16">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#1393CB] transition hover:text-[#FF36A6]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to GRUMAN AI
        </Link>

        <div className="mt-8 border-b border-[#DDCAAF]/15 pb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1393CB]/30 bg-[#1393CB]/10 px-3 py-1 font-mono text-[11px] text-[#1393CB]">
            <Lock className="h-3.5 w-3.5" />
            DATA &amp; PRIVACY PROTECTION
          </div>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-2 font-mono text-xs text-neutral-400">
            Last Updated: December 2026 • GRUMAN AI Studio &amp; Developer Platform
          </p>
        </div>

        <div className="mt-10 space-y-8 text-sm leading-relaxed text-neutral-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Information We Collect</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>
                <strong>Account Information:</strong> Name, email address, and authentication
                credentials when you sign up or log in.
              </li>
              <li>
                <strong>Studio Inputs &amp; Assets:</strong> Text prompts, uploaded reference
                images/audio (`@reference` vault items), and generated outputs.
              </li>
              <li>
                <strong>Billing &amp; Credit Logs:</strong> Credit top-up transactions and
                usage history (payment card details are processed securely by third-party
                payment gateways and never stored directly on GRUMAN AI servers).
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">2. How We Use Your Data</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>To execute your requested image, video, and audio synthesis tasks.</li>
              <li>To maintain your personal Assets Vault and credit ledger across sessions.</li>
              <li>To prevent fraud, abuse, and violations of our Acceptable Use policy.</li>
              <li>
                <strong>No Unauthorized Model Training:</strong> Your private uploaded
                `@reference` assets and paid studio generations are not sold to third parties
                or used to train public foundation models without explicit opt-in consent.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">3. Third-Party Inference Providers</h2>
            <p className="mt-2">
              To deliver high-speed multimodal generation, prompts and reference media are
              transmitted over encrypted TLS connections to vetted GPU inference partners
              solely for processing your generation request.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">4. Data Retention &amp; Deletion</h2>
            <p className="mt-2">
              You may delete individual assets from your Studio Vault or request complete
              account and data deletion at any time by contacting{" "}
              <span className="font-mono text-[#1393CB]">support@gruman.ai</span>.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">5. Cookies &amp; Local Storage</h2>
            <p className="mt-2">
              We use essential browser storage and session tokens to keep you signed in,
              preserve workspace preferences, and track your active credit balance.
            </p>
          </section>
        </div>

        <div className="mt-14 flex items-center justify-between border-t border-[#DDCAAF]/10 pt-6 text-xs text-neutral-500">
          <span>© 2026 GRUMAN AI</span>
          <Link href="/terms" className="text-[#1393CB] hover:underline">
            Read Terms &amp; Conditions →
          </Link>
        </div>
      </div>
    </div>
  );
}