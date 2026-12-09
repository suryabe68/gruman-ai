"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import {
  X,
  Sparkles,
  Check,
  Zap,
  Image as ImageIcon,
  Video,
  AudioLines,
  ShieldCheck,
} from "lucide-react";

interface CreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: string;
}

const CREDIT_PACKS = [
  {
    id: "starter",
    name: "Starter Pack",
    credits: 100,
    bonus: 0,
    inr: "₹499",
    usd: "$6",
    tag: "Pay-As-You-Go",
    popular: false,
    features: [
      "Up to 50 High-Res Flux Images",
      "Or 6 Cinema 4K Video Clips (5s)",
      "Commercial Usage License",
      "Never Expires",
    ],
  },
  {
    id: "creator",
    name: "Creator Studio",
    credits: 350,
    bonus: 50,
    inr: "₹1,499",
    usd: "$18",
    tag: "Most Popular",
    popular: true,
    features: [
      "400 Total Credits (+50 Free Bonus)",
      "Priority GPU Queue (Fast Render)",
      "All 6 Multimodal AI Engines",
      "Unlimited @Reference Vault Storage",
    ],
  },
  {
    id: "pro",
    name: "Cinema Pro",
    credits: 1000,
    bonus: 200,
    inr: "₹3,999",
    usd: "$49",
    tag: "Best Value",
    popular: false,
    features: [
      "1,200 Total Credits (+200 Free Bonus)",
      "4K Pro Upscaling & Camera Rigs",
      "API & Batch Generation Access",
      "Dedicated Studio Support",
    ],
  },
];

export default function CreditsModal({ isOpen, onClose, reason }: CreditsModalProps) {
  const router = useRouter();
  const { user, addCredits } = useAuth();
  const [currency, setCurrency] = useState<"INR" | "USD">("INR");
  const [processingId, setProcessingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSelectPack = (pack: (typeof CREDIT_PACKS)[number]) => {
    if (!user) {
      onClose();
      router.push("/auth?redirect=/studio");
      return;
    }

    setProcessingId(pack.id);
    // Simulated checkout confirmation (ready to wire Razorpay / Stripe webhook)
    setTimeout(() => {
      addCredits(pack.credits + pack.bonus);
      setProcessingId(null);
      onClose();
    }, 650);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-[#DDCAAF]/20 bg-[#08080C] p-6 shadow-[0_30px_100px_rgba(0,0,0,0.95)] sm:p-8">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 flex h-9 w-9 items-center justify-center rounded-full border border-[#DDCAAF]/15 bg-[#0F1016] text-neutral-400 transition hover:border-[#1393CB] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header + Currency Toggle */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDCAAF]/12 pb-6 pr-10">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6D2C15] bg-[#6D2C15]/30 px-3 py-1 text-[11px] font-semibold text-[#DDCAAF]">
              <Zap className="h-3.5 w-3.5 text-[#1393CB]" />
              Zero-Subscription Credit Packs
            </div>
            <h2 className="mt-2.5 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
              Top Up <span className="text-[#1393CB]">Studio Credits</span>
            </h2>
            {reason && (
              <p className="mt-1 text-xs font-medium text-[#FF36A6]">{reason}</p>
            )}
          </div>

          {/* INR / USD Switcher */}
          <div className="flex items-center rounded-xl border border-[#DDCAAF]/15 bg-[#0E0E14] p-1">
            {(["INR", "USD"] as const).map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => setCurrency(curr)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  currency === curr
                    ? "bg-[#1393CB] text-black"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                {curr === "INR" ? "₹ INR" : "$ USD"}
              </button>
            ))}
          </div>
        </div>

        {/* Modality Credit Cost Strip */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl border border-[#DDCAAF]/10 bg-[#0C0C12] p-3 text-center">
          <div className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2">
            <ImageIcon className="h-4 w-4 text-[#1393CB]" />
            <span className="text-[11px] text-neutral-300">
              Image: <strong className="text-white">2 Cr</strong>
            </span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 border-x border-[#DDCAAF]/10 sm:flex-row sm:gap-2">
            <AudioLines className="h-4 w-4 text-[#DDCAAF]" />
            <span className="text-[11px] text-neutral-300">
              Audio: <strong className="text-white">3 Cr</strong>
            </span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2">
            <Video className="h-4 w-4 text-[#FF36A6]" />
            <span className="text-[11px] text-neutral-300">
              Video (5s): <strong className="text-white">15 Cr</strong>
            </span>
          </div>
        </div>

        {/* 3 Credit Packs Grid */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {CREDIT_PACKS.map((pack) => {
            const totalCredits = pack.credits + pack.bonus;
            const isLoading = processingId === pack.id;

            return (
              <div
                key={pack.id}
                className={`relative flex flex-col justify-between rounded-2xl border p-5 transition ${
                  pack.popular
                    ? "border-[#1393CB] bg-gradient-to-b from-[#1393CB]/15 via-[#0B0C12] to-[#09090D] shadow-[0_0_35px_rgba(19,147,203,0.18)]"
                    : "border-[#DDCAAF]/15 bg-[#0B0B10] hover:border-[#DDCAAF]/35"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        pack.popular
                          ? "bg-[#1393CB] text-black"
                          : "border border-[#DDCAAF]/20 bg-black/50 text-[#DDCAAF]"
                      }`}
                    >
                      {pack.tag}
                    </span>
                    {pack.bonus > 0 && (
                      <span className="text-[11px] font-bold text-[#FF36A6]">
                        +{pack.bonus} Bonus
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 text-lg font-bold text-white">{pack.name}</h3>

                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display text-4xl font-bold text-white">
                      {currency === "INR" ? pack.inr : pack.usd}
                    </span>
                    <span className="font-mono text-xs text-[#1393CB]">
                      / {totalCredits} Credits
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 border-t border-[#DDCAAF]/10 pt-4">
                    {pack.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2 text-xs text-neutral-300"
                      >
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1393CB]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSelectPack(pack)}
                  className={`mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition ${
                    pack.popular
                      ? "bg-[#1393CB] text-black shadow-[0_0_20px_rgba(19,147,203,0.35)] hover:bg-[#1aa7e5]"
                      : "bg-[#DDCAAF] text-black hover:bg-white"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isLoading
                    ? "Crediting Studio..."
                    : `Get ${totalCredits} Credits`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer Note */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#DDCAAF]/10 pt-4 text-[11px] text-neutral-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#1393CB]" />
            One-time top-up • No recurring auto-debit • Instant credit activation
          </span>
          <span className="font-mono text-[#DDCAAF]">
            Current Balance: {user?.credits ?? 0} Credits
          </span>
        </div>
      </div>
    </div>
  );
}