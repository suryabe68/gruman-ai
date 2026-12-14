"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Globe,
  ArrowUpRight,
  Copy,
  Check,
  Smartphone,
  Laptop,
  Sparkles,
  Film,
  Image as ImageIcon,
  AudioLines,
  Camera,
} from "lucide-react";

type MenuKey =
  | "studio"
  | "api"
  | "resources"
  | "features"
  | "about"
  | "download"
  | null;

const LANGUAGES = ["English", "தமிழ்", "हिन्दी", "日本語", "Español", "한국어"];

interface NavbarMegaMenuProps {
  user: { name: string } | null;
  onEnterApp: (customPrompt?: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
}

export default function NavbarMegaMenu({
  user,
  onEnterApp,
  language,
  setLanguage,
}: NavbarMegaMenuProps) {
  const [activeMenu, setActiveMenu] = useState<MenuKey>(null);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [desktopPlatform, setDesktopPlatform] = useState<"mac" | "windows" | null>(null);

  const handleCopySupport = () => {
    navigator.clipboard.writeText("support@gruman.ai");
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const navItems: { key: MenuKey; label: string; href?: string }[] = [
    { key: "studio", label: "Creative Studio" },
    { key: "api", label: "API", href: "#api" },
    { key: "resources", label: "Resources", href: "#resources" },
    { key: "features", label: "Features", href: "#features" },
    { key: "about", label: "About Us", href: "#about" },
    { key: "download", label: "Download" },
  ];

  return (
    <div
      onMouseLeave={() => { setActiveMenu(null); setDesktopPlatform(null); }}
      className="relative z-40 w-full"
    >
      {/* TOP BAR */}
      <header
        className={`flex items-center justify-between px-6 py-5 transition-colors duration-300 lg:px-12 ${
          activeMenu ? "bg-[#050508]/95 backdrop-blur-2xl" : "bg-transparent"
        }`}
      >
        {/* Brand Logo: GRUMAN AI */}
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#89F336]/60 bg-black/50 shadow-[0_0_20px_rgba(255,54,166,0.25)] backdrop-blur-md">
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
          <span className="font-display text-2xl font-bold tracking-wider text-white">
            GRUMAN{" "}
            <span className="bg-gradient-to-r from-[#1393CB] to-[#89F336] bg-clip-text text-transparent">
              AI
            </span>
          </span>
        </button>

        {/* CENTER HOVER NAV LINKS */}
        <nav className="hidden items-center gap-7 text-xs font-medium text-white/85 md:flex lg:gap-9">
          {navItems.map((item) => {
            const isActive = activeMenu === item.key;
            return (
              <div
                key={item.key}
                onMouseEnter={() => setActiveMenu(item.key)}
                className="relative py-2"
              >
                {item.href ? (
                  <a
                    href={item.href}
                    onClick={() => setActiveMenu(null)}
                    className={`transition ${
                      isActive ? "text-white" : "hover:text-[#89F336]"
                    }`}
                  >
                    {item.label}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEnterApp()}
                    className={`transition ${
                      isActive ? "text-white" : "hover:text-[#89F336]"
                    }`}
                  >
                    {item.label}
                  </button>
                )}

                {/* Active Pink -> Cyan Indicator Bar */}
                <span
                  className={`absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-gradient-to-r from-[#89F336] to-[#1393CB] transition-all duration-300 ${
                    isActive ? "opacity-100 scale-x-100" : "opacity-0 scale-x-0"
                  }`}
                />
              </div>
            );
          })}
        </nav>

        {/* RIGHT CONTROLS: LANGUAGE + TRY NOW */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowLangMenu(!showLangMenu)}
              className="flex items-center gap-1.5 text-xs font-medium text-white/90 transition hover:text-[#89F336]"
            >
              <Globe className="h-3.5 w-3.5 text-[#1393CB]" />
              <span>{language}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>

            {showLangMenu && (
              <div className="absolute right-0 mt-3 max-h-64 w-36 overflow-y-auto rounded-xl border border-[#89F336]/30 bg-[#07070C]/95 py-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.95)] backdrop-blur-xl">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setLanguage(lang);
                      setShowLangMenu(false);
                    }}
                    className={`block w-full px-4 py-2 text-left text-xs transition ${
                      language === lang
                        ? "bg-gradient-to-r from-[#89F336]/20 to-[#1393CB]/20 font-bold text-[#89F336]"
                        : "text-neutral-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onEnterApp()}
            className="rounded-full border border-[#89F336]/70 bg-gradient-to-r from-[#89F336]/20 to-[#1393CB]/20 px-5 py-1.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(255,54,166,0.25)] backdrop-blur-md transition hover:border-[#89F336] hover:from-[#89F336] hover:to-[#1393CB] hover:text-black"
          >
            {user ? "Open Studio" : "Try Now"}
          </button>
        </div>
      </header>

      {/* FULL-WIDTH HOVER MEGA-PANEL (Matches Kling AI Video Reference) */}
      {activeMenu && (
        <div className="absolute inset-x-0 top-full border-b border-[#89F336]/25 bg-[#050508]/95 px-6 py-9 shadow-[0_30px_80px_rgba(0,0,0,0.95)] backdrop-blur-2xl lg:px-24">
          <div className="mx-auto max-w-5xl">
            {/* 1. CREATIVE STUDIO PANEL */}
            {activeMenu === "studio" && (
              <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
                <div className="space-y-3.5 md:col-span-5">
                  <p className="font-mono text-[10px] tracking-widest text-[#89F336] uppercase">
                    Multimodal Engines
                  </p>
                  <Link
                    href="/studio?mode=t2i"
                    className="flex items-center gap-2.5 text-sm font-medium text-neutral-200 transition hover:text-[#1393CB]"
                  >
                    <ImageIcon className="h-4 w-4 text-[#89F336]" />
                    Image Generation
                  </Link>
                  <Link
                    href="/studio?mode=t2v"
                    className="flex items-center gap-2.5 text-sm font-medium text-neutral-200 transition hover:text-[#1393CB]"
                  >
                    <Film className="h-4 w-4 text-[#1393CB]" />
                    Video Generation
                  </Link>
                  <Link
                    href="/studio?mode=i2v"
                    className="flex items-center gap-2.5 text-sm font-medium text-neutral-200 transition hover:text-[#1393CB]"
                  >
                    <Camera className="h-4 w-4 text-[#89F336]" />
                    Camera Motion Control
                  </Link>
                  <Link
                    href="/studio?mode=audio"
                    className="flex items-center gap-2.5 text-sm font-medium text-neutral-200 transition hover:text-[#1393CB]"
                  >
                    <AudioLines className="h-4 w-4 text-[#1393CB]" />
                    Neural Voice & Foley SFX
                  </Link>
                  <Link
                    href="/workspace"
                    className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[#DDCAAF] hover:text-[#89F336]"
                  >
                    Explore All Studio Tools <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="rounded-2xl border border-[#89F336]/25 bg-gradient-to-br from-[#140912] via-[#0B0B12] to-[#08131A] p-6 md:col-span-7">
                  <span className="rounded-full bg-[#89F336]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#89F336]">
                    GRUMAN 4.0 ENGINE
                  </span>
                  <h4 className="mt-3 font-display text-2xl font-bold text-white">
                    Zero-Loss Cinema Creation Suite
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
                    Direct 24fps anamorphic shots with live 3D camera rigs and locked @subject
                    references—credits never expire.
                  </p>
                  <button
                    type="button"
                    onClick={() => onEnterApp()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#89F336] to-[#1393CB] px-4 py-2 text-xs font-bold text-black transition hover:opacity-90"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Launch Workspace
                  </button>
                </div>
              </div>
            )}

            {/* 2. API PANEL */}
            {activeMenu === "api" && (
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                <div className="space-y-3.5">
                  <p className="font-mono text-[10px] tracking-widest text-[#89F336] uppercase">
                    Developer Platform
                  </p>
                  <a
                    href="#api"
                    onClick={() => setActiveMenu(null)}
                    className="block text-sm font-medium text-neutral-200 transition hover:text-[#89F336]"
                  >
                    Platform Homepage
                  </a>
                  <a
                    href="#api"
                    onClick={() => setActiveMenu(null)}
                    className="block text-sm font-medium text-neutral-200 transition hover:text-[#1393CB]"
                  >
                    Zero-Loss API Credit Pricing
                  </a>
                  <a
                    href="#api"
                    onClick={() => setActiveMenu(null)}
                    className="block text-sm font-medium text-neutral-200 transition hover:text-[#89F336]"
                  >
                    REST & Webhook Documentation
                  </a>
                </div>
                <div className="rounded-2xl border border-[#1393CB]/25 bg-[#090B10] p-5">
                  <p className="font-mono text-xs text-[#1393CB]">POST /v1/generations</p>
                  <p className="mt-1.5 text-xs text-neutral-400">
                    Integrate Gruman 4.0 Video, Keyframe Image, and Foley Audio directly into
                    your production pipeline with unified credit billing.
                  </p>
                </div>
              </div>
            )}

            {/* 3. RESOURCES PANEL (3-Column Grid like Kling AI) */}
            {activeMenu === "resources" && (
              <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
                <div className="space-y-3">
                  <a
                    href="#resources"
                    onClick={() => setActiveMenu(null)}
                    className="flex items-center gap-1.5 text-sm font-bold text-white hover:text-[#89F336]"
                  >
                    Gruman AI User Guide <ArrowUpRight className="h-3.5 w-3.5 text-[#89F336]" />
                  </a>
                  <ul className="space-y-2.5 text-xs text-neutral-400">
                    <li><Link href="/studio?mode=t2v" className="hover:text-white">Gruman 4.0 Cinema</Link></li>
                    <li><Link href="/studio?mode=t2i" className="hover:text-white">Gruman IMAGE 4.0</Link></li>
                    <li><Link href="/studio?mode=i2v" className="hover:text-white">Camera Rig Manual</Link></li>
                    <li><Link href="/assets" className="hover:text-white">@Reference Vault Guide</Link></li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <a
                    href="#resources"
                    onClick={() => setActiveMenu(null)}
                    className="flex items-center gap-1.5 text-sm font-bold text-white hover:text-[#1393CB]"
                  >
                    Release History <ArrowUpRight className="h-3.5 w-3.5 text-[#1393CB]" />
                  </a>
                  <ul className="space-y-2.5 text-xs text-neutral-400">
                    <li className="hover:text-white">Cinema-Grade 24fps Motion Engine</li>
                    <li className="hover:text-white">Zero-Loss Rollover Credit Packs</li>
                    <li className="hover:text-white">Inline @Subject Autocomplete</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <a
                    href="#resources"
                    onClick={() => setActiveMenu(null)}
                    className="flex items-center gap-1.5 text-sm font-bold text-white hover:text-[#89F336]"
                  >
                    Creator Showcase <ArrowUpRight className="h-3.5 w-3.5 text-[#89F336]" />
                  </a>
                  <ul className="space-y-2.5 text-xs text-neutral-400">
                    <li className="hover:text-white">Directing Anamorphic Neon Shots</li>
                    <li className="hover:text-white">Syncing Sub-Bass Foley Stems</li>
                    <li className="hover:text-white">Multi-Shot Character Consistency</li>
                  </ul>
                </div>
              </div>
            )}

            {/* 4. FEATURES PANEL (3-Column Video / Image / Popular) */}
            {activeMenu === "features" && (
              <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
                <div className="space-y-2.5">
                  <p className="text-xs font-bold tracking-wider text-[#89F336] uppercase">
                    Video
                  </p>
                  <ul className="space-y-2.5 text-xs text-neutral-300">
                    <li><Link href="/studio?mode=t2v" className="hover:text-[#89F336]">Video Generation</Link></li>
                    <li><Link href="/studio?mode=t2v" className="hover:text-[#89F336]">Text to Video</Link></li>
                    <li><Link href="/studio?mode=i2v" className="hover:text-[#89F336]">Image to Video</Link></li>
                    <li><Link href="/studio?mode=i2v" className="hover:text-[#89F336]">3D Camera Motion Rig</Link></li>
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-bold tracking-wider text-[#1393CB] uppercase">
                    Image & Audio
                  </p>
                  <ul className="space-y-2.5 text-xs text-neutral-300">
                    <li><Link href="/studio?mode=t2i" className="hover:text-[#1393CB]">AI Keyframe Generator</Link></li>
                    <li><Link href="/studio?mode=t2i" className="hover:text-[#1393CB]">Text to Image (2 Cr)</Link></li>
                    <li><Link href="/studio?mode=audio" className="hover:text-[#1393CB]">Neural Voice & SFX (3 Cr)</Link></li>
                    <li><Link href="/assets" className="hover:text-[#1393CB]">@Asset Vault Manager</Link></li>
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-bold tracking-wider text-[#DDCAAF] uppercase">
                    Popular
                  </p>
                  <ul className="space-y-2.5 text-xs text-neutral-300">
                    <li><Link href="/studio?mode=i2v" className="hover:text-white">Motion Control</Link></li>
                    <li><Link href="/assets" className="hover:text-white">Consistent AI Avatar</Link></li>
                    <li><a href="#features" onClick={() => setActiveMenu(null)} className="hover:text-white">Rollover Credit Packs</a></li>
                  </ul>
                </div>
              </div>
            )}

            {/* 5. ABOUT US PANEL */}
            {activeMenu === "about" && (
              <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <div className="space-y-3 text-xs text-neutral-300">
                  <a href="#about" onClick={() => setActiveMenu(null)} className="block text-sm font-semibold text-white hover:text-[#89F336]">
                    Our Zero-Loss Studio Mission
                  </a>
                  <a href="#about" onClick={() => setActiveMenu(null)} className="block hover:text-[#1393CB]">
                    Creator Affiliate Program
                  </a>
                  <div className="flex items-center gap-3">
  <Link href="/terms" className="hover:text-[#89F336]">
    Terms of Use
  </Link>
  <Link href="/privacy" className="hover:text-[#1393CB]">
    Privacy Policy
  </Link>
</div>
                  <button
                    type="button"
                    onClick={handleCopySupport}
                    className="flex items-center gap-2 text-neutral-300 hover:text-[#89F336]"
                  >
                    <span>Contact Us: support@gruman.ai</span>
                    {copiedEmail ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                        <Check className="h-3 w-3" /> Copied
                      </span>
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-neutral-500" />
                    )}
                  </button>
                </div>

                <div className="max-w-sm rounded-2xl border border-[#89F336]/25 bg-[#0A0A10] p-5">
                  <p className="text-xs font-bold text-white">Built for Creators</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                    No expiring monthly tokens. Top up once and create across Video, Image, and
                    Audio whenever inspiration hits.
                  </p>
                </div>
              </div>
            )}

            {/* 6. DOWNLOAD PANEL (iOS / Android QR + Desktop Mac / Windows) */}
            {activeMenu === "download" && (
              <div className="grid grid-cols-1 items-center gap-8 sm:grid-cols-3">
                <div className="flex items-center gap-4 rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A10] p-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[#89F336]/40 bg-white p-1.5 text-black">
                    <Smartphone className="h-10 w-10 text-black" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">iOS App</p>
                    <p className="mt-0.5 text-[11px] text-neutral-400">Scan to preview on iPhone</p>
                    <span className="mt-2 inline-block rounded bg-[#89F336]/15 px-2 py-0.5 font-mono text-[10px] text-[#89F336]">
                      Coming Soon
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A10] p-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[#1393CB]/40 bg-white p-1.5 text-black">
                    <Smartphone className="h-10 w-10 text-black" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Android App</p>
                    <p className="mt-0.5 text-[11px] text-neutral-400">Mobile Studio Companion</p>
                    <span className="mt-2 inline-block rounded bg-[#89F336]/15 px-2 py-0.5 font-mono text-[10px] text-[#89F336]">
                      Coming Soon
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#89F336]/25 bg-[#0A0A10] p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Laptop className="h-4 w-4 text-[#89F336]" />
                      Desktop Studio
                    </div>
                    {desktopPlatform && (
                      <button
                        type="button"
                        onClick={() => setDesktopPlatform(null)}
                        className="text-[10px] font-semibold text-[#1393CB] hover:underline"
                      >
                        ← Back
                      </button>
                    )}
                  </div>

                  {!desktopPlatform && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDesktopPlatform("mac")}
                        className="flex-1 rounded-lg bg-gradient-to-r from-[#1393CB] to-[#89F336] py-2 text-[11px] font-semibold text-neutral-200 transition hover:border-[#89F336] hover:opacity-90"
                      >
                        Mac
                      </button>
                      <button
                        type="button"
                        onClick={() => setDesktopPlatform("windows")}
                        className="flex-1 rounded-lg bg-gradient-to-r from-[#89F336] to-[#1393CB] py-2 text-[11px] font-semibold text-neutral-200 transition hover:border-[#89F336] hover:opacity-90"
                      >
                        Windows
                      </button>
                    </div>
                  )}

                  {desktopPlatform === "mac" && (
                    <div className="mt-3 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onEnterApp()}
                        className="flex w-full items-center justify-between rounded-lg bg-gradient-to-r from-[#89F336] to-[#1393CB] px-3 py-1.5 text-[11px] font-bold text-black transition hover:opacity-90"
                      >
                        <span>Apple Silicon (M1–M4)</span>
                        <span className="font-mono text-[9px]">.dmg</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnterApp()}
                        className="flex w-full items-center justify-between rounded-lg border border-[#DDCAAF]/20 bg-black/60 px-3 py-1.5 text-[11px] font-semibold text-neutral-200 transition hover:border-[#1393CB] hover:text-white"
                      >
                        <span>Intel Mac (x64)</span>
                        <span className="font-mono text-[9px] text-neutral-400">.dmg</span>
                      </button>
                    </div>
                  )}

                  {desktopPlatform === "windows" && (
                    <div className="mt-3 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onEnterApp()}
                        className="flex w-full items-center justify-between rounded-lg bg-gradient-to-r from-[#89F336] to-[#1393CB] px-3 py-1.5 text-[11px] font-bold text-black transition hover:opacity-90"
                      >
                        <span>Windows 11 / 10 (64-bit)</span>
                        <span className="font-mono text-[9px]">.exe</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnterApp()}
                        className="flex w-full items-center justify-between rounded-lg border border-[#DDCAAF]/20 bg-black/60 px-3 py-1.5 text-[11px] font-semibold text-neutral-200 transition hover:border-[#1393CB] hover:text-white"
                      >
                        <span>Windows on ARM64</span>
                        <span className="font-mono text-[9px] text-neutral-400">.msix</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}