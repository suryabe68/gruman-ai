"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Film,
  Image as ImageIcon,
  AudioLines,
  Camera,
  AtSign,
  Terminal,
  Copy,
  Check,
  BookOpen,
  Sparkles,
  ShieldCheck,
  ArrowUpRight,
  Layers,
} from "lucide-react";

const FEATURES = [
  {
    icon: Film,
    title: "Cinema Text & Image-to-Video",
    tag: "15 Credits / 5s",
    desc: "Generate 24fps anamorphic sequences with temporal consistency, natural physics, and rich lighting control.",
  },
  {
    icon: Camera,
    title: "Live 3D Camera Motion Rigs",
    tag: "Director Control",
    desc: "Command exact Dolly Push-In, Orbit, Crane Up, Tilt, and Handheld camera trajectories before rendering.",
  },
  {
    icon: AtSign,
    title: "@Reference Vault Tagging",
    tag: "Character Lock",
    desc: "Tag saved subjects, environments, and soundscapes inline using @handles to keep identity locked across shots.",
  },
  {
    icon: ImageIcon,
    title: "Ultra-Sharp Keyframe Stills",
    tag: "2 Credits / Frame",
    desc: "Craft high-detail concept stills and keyframe plates ready to animate directly into video sequences.",
  },
  {
    icon: AudioLines,
    title: "Foley SFX & Neural Voice",
    tag: "3 Credits / Clip",
    desc: "Synthesize cinematic sub-bass impacts, ambient atmospheres, and expressive dialogue stems.",
  },
  {
    icon: Layers,
    title: "Zero-Loss Rollover Credits",
    tag: "No Expiry",
    desc: "Pay only for what you render. Top-up credits never expire at month-end—zero wasted subscriptions.",
  },
];

const API_SNIPPET = `curl -X POST https://api.gruman.ai/v1/generations \\
  -H "Authorization: Bearer $GRUMAN_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "modality": "image_to_video",
    "prompt": "@solaris_hero walking through neon Tokyo rain, 35mm anamorphic",
    "camera_rig": "dolly_push_in",
    "duration_sec": 5,
    "aspect_ratio": "16:9"
  }'`;

const RESOURCES = [
  {
    category: "Prompt Architecture",
    title: "Structuring Lens, Lighting & Motion Cues",
    summary: "Learn how to order subject action, focal length (35mm/85mm), and atmospheric lighting for predictable renders.",
  },
  {
    category: "Subject Consistency",
    title: "Mastering @Reference Tags Across Scenes",
    summary: "Upload once to your Assets Vault and reuse @character_id across multi-shot storyboards.",
  },
  {
    category: "Audio & Post",
    title: "Layering Foley Stems with Video Rigs",
    summary: "Pair camera motion velocity with synchronized low-end SFX stems for theatrical impact.",
  },
];

export default function LandingSections() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(API_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative z-10 bg-[#050508] text-white">
      {/* 1. FEATURES SECTION */}
      <section
        id="features"
        className="mx-auto max-w-6xl scroll-mt-20 border-t border-[#DDCAAF]/10 px-6 py-24"
      >
        <div className="mb-14 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs font-semibold tracking-widest text-[#1393CB] uppercase">
              01 / Multimodal Engine
            </p>
            <h2 className="mt-2 font-['Economica'] text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
              Built for AI Film Directors
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-neutral-400">
            Every tool in GRUMAN AI is engineered around deterministic camera control,
            consistent character assets, and transparent credit economics.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="group rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0F] p-6 transition hover:border-[#1393CB]/60"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1393CB]/30 bg-[#1393CB]/10 text-[#1393CB]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono rounded-full border border-[#DDCAAF]/15 bg-black/60 px-2.5 py-1 text-[10px] text-[#DDCAAF]">
                    {feat.tag}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white group-hover:text-[#1393CB]">
                  {feat.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. DEVELOPER API SECTION */}
      <section
        id="api"
        className="mx-auto max-w-6xl scroll-mt-20 border-t border-[#DDCAAF]/10 px-6 py-24"
      >
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-mono text-xs font-semibold tracking-widest text-[#FF36A6] uppercase">
              02 / Developer API
            </p>
            <h2 className="mt-2 font-['Economica'] text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
              Unified Multimodal Endpoint
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-neutral-400">
              Trigger image, video, and audio synthesis from a single REST API using your
              existing Studio Credits. Webhook callbacks included for async 4K video renders.
            </p>

            <div className="mt-6 space-y-2.5 text-xs text-neutral-300">
              <div className="flex items-center justify-between rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0F] px-4 py-2.5">
                <span>Text / Image-to-Video (5s)</span>
                <span className="font-mono font-bold text-[#1393CB]">15 Credits / call</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0F] px-4 py-2.5">
                <span>Neural Audio & Foley SFX</span>
                <span className="font-mono font-bold text-[#1393CB]">3 Credits / call</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0F] px-4 py-2.5">
                <span>Keyframe Image Render</span>
                <span className="font-mono font-bold text-[#1393CB]">2 Credits / call</span>
              </div>
            </div>

            <div className="mt-6">
              <Link
                href="/auth"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1393CB] px-5 py-2.5 text-xs font-bold text-black transition hover:bg-[#1aa7e5]"
              >
                <Terminal className="h-4 w-4" />
                Generate API Key
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[#1393CB]/30 bg-[#08080D] shadow-[0_25px_70px_rgba(0,0,0,0.85)]">
              <div className="flex items-center justify-between border-b border-[#DDCAAF]/10 bg-[#0D0D14] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF36A6]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DDCAAF]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#1393CB]" />
                  <span className="font-mono ml-2 text-[11px] text-neutral-400">
                    POST /v1/generations
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 rounded-lg border border-[#DDCAAF]/20 bg-black/60 px-2.5 py-1 text-[11px] text-[#DDCAAF] transition hover:border-[#1393CB] hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy cURL
                    </>
                  )}
                </button>
              </div>
              <pre className="font-mono overflow-x-auto p-5 text-xs leading-relaxed text-[#DDCAAF]">
                <code>{API_SNIPPET}</code>
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 3. RESOURCES SECTION */}
      <section
        id="resources"
        className="mx-auto max-w-6xl scroll-mt-20 border-t border-[#DDCAAF]/10 px-6 py-24"
      >
        <div className="mb-12 flex items-center justify-between">
          <div>
            <p className="font-mono text-xs font-semibold tracking-widest text-[#DDCAAF] uppercase">
              03 / Studio Playbooks
            </p>
            <h2 className="mt-2 font-['Economica'] text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
              Resources & Prompt Craft
            </h2>
          </div>
          <BookOpen className="hidden h-8 w-8 text-[#1393CB] sm:block" />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {RESOURCES.map((res) => (
            <Link
              key={res.title}
              href="/studio"
              className="group flex flex-col justify-between rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0F] p-6 transition hover:border-[#1393CB]/60"
            >
              <div>
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[#1393CB] uppercase">
                  {res.category}
                </span>
                <h3 className="mt-2 text-base font-bold text-white group-hover:text-[#DDCAAF]">
                  {res.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                  {res.summary}
                </p>
              </div>
              <div className="mt-6 flex items-center gap-1 text-xs font-semibold text-[#1393CB]">
                <span>Try in Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. ABOUT US & FINAL CTA SECTION */}
      <section
        id="about"
        className="mx-auto max-w-6xl scroll-mt-20 border-t border-[#DDCAAF]/10 px-6 py-24"
      >
        <div className="rounded-3xl border border-[#1393CB]/30 bg-gradient-to-br from-[#0D131A] via-[#09090E] to-[#140B12] p-8 sm:p-12">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#DDCAAF]/20 bg-black/50 px-3 py-1 text-[11px] font-semibold text-[#DDCAAF]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1393CB]" />
                Zero-Loss Creator Economics
              </div>
              <h2 className="mt-4 font-['Economica'] text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl">
                About GRUMAN AI
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-neutral-300">
                Built for independent filmmakers, creative studios, and visual storytellers
                tired of rigid monthly credit expirations. GRUMAN AI combines cinema-grade
                video, keyframe imaging, and neural sound design inside one unified workspace—starting
                with a free sample render and permanent rollover credit packs.
              </p>
            </div>

            <div className="flex flex-col gap-3 lg:col-span-4 lg:items-end">
              <Link
                href="/workspace"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1393CB] px-6 py-3.5 text-sm font-extrabold text-black shadow-[0_0_30px_rgba(19,147,203,0.4)] transition hover:bg-[#1aa7e5] lg:w-auto"
              >
                <Sparkles className="h-4 w-4" />
                Launch Studio Workspace
              </Link>
              <span className="text-[11px] text-neutral-400">
                1 Free Sample Image • No Credit Card Required
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-[#DDCAAF]/10 pt-8 text-xs text-neutral-500 sm:flex-row">
          <div className="flex items-center gap-2 font-bold tracking-wider text-white">
            <span className="h-2 w-2 rounded-full bg-[#1393CB]" />
            GRUMAN AI
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-[#DDCAAF]">Features</a>
            <a href="#api" className="hover:text-[#DDCAAF]">API</a>
            <a href="#resources" className="hover:text-[#DDCAAF]">Resources</a>
            <a href="#about" className="hover:text-[#DDCAAF]">About Us</a>
            <Link href="/workspace" className="text-[#1393CB] hover:underline">Workspace</Link>
            <Link href="/terms" className="hover:text-[#FF36A6]">Terms</Link>
            <Link href="/privacy" className="hover:text-[#1393CB]">Privacy</Link>
          </div>
          <p>© 2026 GRUMAN AI. All rights reserved.</p>
        </footer>
      </section>
    </div>
  );
}