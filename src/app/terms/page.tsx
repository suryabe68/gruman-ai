import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function TermsOfServicePage() {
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
          <div className="inline-flex items-center gap-2 rounded-full border border-[#FF36A6]/30 bg-[#FF36A6]/10 px-3 py-1 font-mono text-[11px] text-[#FF36A6]">
            <ShieldCheck className="h-3.5 w-3.5" />
            LEGAL DOCUMENTATION
          </div>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
            Terms & Conditions
          </h1>
          <p className="mt-2 font-mono text-xs text-neutral-400">
            Last Updated: December 2026 • Effective for GRUMAN AI Web & API Services
          </p>
        </div>

        <div className="mt-10 space-y-8 text-sm leading-relaxed text-neutral-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Acceptance of Terms</h2>
            <p className="mt-2">
              By accessing or using GRUMAN AI (&ldquo;Platform&rdquo;, &ldquo;Service&rdquo;),
              including our multimodal studio, asset vault, and developer APIs, you agree to
              be bound by these Terms &amp; Conditions. If you do not agree, please discontinue
              use of the Service.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              2. Zero-Loss Credit System &amp; Payments
            </h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>
                <strong>Pay-As-You-Go Credits:</strong> Generations consume credits based on
                modality (e.g., Image Generation: 2 Credits, Neural Audio/SFX: 3 Credits,
                Cinema Video Generation: 15 Credits).
              </li>
              <li>
                <strong>Rollover Policy:</strong> Purchased top-up credits remain active in
                your account and do not expire at the end of a billing cycle, provided your
                account remains active and compliant with these Terms.
              </li>
              <li>
                <strong>Refunds:</strong> Unused credit packs may be eligible for refund
                within 7 days of purchase if zero credits from that pack have been spent.
                Failed generations due to system errors are automatically refunded to your
                credit balance.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              3. Content Ownership &amp; Commercial Rights
            </h2>
            <p className="mt-2">
              Subject to compliance with these Terms and applicable law, you retain ownership
              rights to the prompts you input and the AI-generated video, image, and audio
              outputs produced using paid credits, including for commercial projects, client
              deliverables, and media production.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              4. Acceptable Use &amp; Prohibited Content
            </h2>
            <p className="mt-2">You agree not to use GRUMAN AI to generate or upload:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Non-consensual deepfakes, likeness impersonation, or harassment material.</li>
              <li>Sexually explicit, violent, self-harm, or illegal content.</li>
              <li>Material that infringes third-party copyrights, trademarks, or publicity rights.</li>
              <li>Automated scraping, reverse-engineering, or abuse of free sample quotas.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">5. Service Availability &amp; Liability</h2>
            <p className="mt-2">
              GRUMAN AI is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
              basis. While we strive for uninterrupted rendering pipelines, output artifacts
              are probabilistic in nature. To the maximum extent permitted by law, GRUMAN AI
              shall not be liable for indirect, incidental, or consequential damages arising
              from use of generated media.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">6. Contact</h2>
            <p className="mt-2">
              For billing, copyright, or legal inquiries, contact{" "}
              <span className="font-mono text-[#1393CB]">support@gruman.ai</span>.
            </p>
          </section>
        </div>

        <div className="mt-14 flex items-center justify-between border-t border-[#DDCAAF]/10 pt-6 text-xs text-neutral-500">
          <span>© 2026 GRUMAN AI</span>
          <Link href="/privacy" className="text-[#FF36A6] hover:underline">
            Read Privacy Policy →
          </Link>
        </div>
      </div>
    </div>
  );
}