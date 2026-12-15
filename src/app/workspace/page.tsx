"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import CreditModal from "@/components/CreditModal";
import PromptReferenceDropdown from "@/components/PromptReferenceDropdown";
import AccountPopover from "@/components/AccountPopover";
import { VIDEO_SAMPLES, VideoSampleItem } from "@/data/videoSamples";
import SampleVideoCard from "@/components/SampleVideoCard";
import SampleLightboxModal from "@/components/SampleLightboxModal";
import {
  Home,
  Sparkles,
  LayoutGrid,
  FolderOpen,
  Plus,
  Video,
  Image as ImageIcon,
  AudioLines,
  Mic,
  Film,
  Type,
  SlidersHorizontal,
  Search,
  Upload,
  ChevronDown,
  Wand2,
  Code2,
  Layers,
  Clapperboard,
  Palette,
  Music,
  Camera,
  RotateCcw,
} from "lucide-react";

const MODALITY_OPTIONS = [
  { id: "t2v", label: "Text-to-Video", icon: Video, engine: "GRUMAN 4.0" },
  { id: "i2v", label: "Image-to-Video", icon: Film, engine: "Kling 1.6 Pro" },
  { id: "t2i", label: "Text-to-Image", icon: ImageIcon, engine: "Flux.1 Pro" },
  { id: "t2a", label: "Text-to-Audio", icon: AudioLines, engine: "ElevenLabs SFX" },
  { id: "a2i", label: "Audio-to-Image", icon: Mic, engine: "Beat-Sync v2" },
  { id: "a2v", label: "Audio-to-Video", icon: Type, engine: "Sync Labs HD" },
];

const ASPECT_RATIOS = [
  { id: "Auto", label: "Auto", w: 14, h: 14, isAuto: true },
  { id: "21:9", label: "21:9", w: 18, h: 9 },
  { id: "16:9", label: "16:9", w: 16, h: 10 },
  { id: "4:3", label: "4:3", w: 14, h: 11 },
  { id: "1:1", label: "1:1", w: 12, h: 12 },
  { id: "3:4", label: "3:4", w: 11, h: 14 },
  { id: "9:16", label: "9:16", w: 9, h: 16 },
];

const CAMERA_PRESETS = ["Auto", "Dolly Zoom", "Pan Left", "FPV Orbit", "Tilt Up"];

const SKILLS_PRESETS = [
  { name: "Ads", icon: Sparkles, prompt: "Luxury commercial product shot, dramatic rim lighting, 4K" },
  { name: "Film", icon: Clapperboard, prompt: "Anamorphic cinema wide shot, moody dusk atmosphere, 35mm" },
  { name: "Design", icon: Palette, prompt: "Minimalist architectural concept art, warm sand and obsidian tones" },
  { name: "Audio FX", icon: Music, prompt: "Deep cinematic bass pulse with atmospheric synth texture" },
];

const QUICK_TOOL_TILES = [
  {
    id: "t2v",
    title: "Video Generation",
    subtitle: "Pro Visuals, Great Stories",
    tag: "4.0",
    image: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=500&auto=format&fit=crop",
  },
  {
    id: "t2a",
    title: "Audio & Lip-Sync",
    subtitle: "Voice, SFX & Beat-Sync",
    tag: "SFX",
    image: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?q=80&w=500&auto=format&fit=crop",
  },
  {
    id: "t2i",
    title: "Image Generation",
    subtitle: "Realistic, Crystal Clear",
    tag: "PRO",
    image: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=500&auto=format&fit=crop",
  },
  {
    id: "i2v",
    title: "Motion & Character",
    subtitle: "Animate Any Static Frame",
    tag: "I2V",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=500&auto=format&fit=crop",
  },
];

export default function GrumanAppHome() {
  const {
    user,
    isDemoMode,
    serverSession,
    authLoading,
  } = useAuth();
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (authLoading) return;

    const hasIdentity = isDemoMode
      ? user !== null
      : serverSession !== null;

    if (!hasIdentity) {
      router.replace("/auth?redirect=/workspace");
    }
  }, [
    router,
    user,
    isDemoMode,
    serverSession,
    authLoading,
  ]);

  const [selectedModality, setSelectedModality] = useState(MODALITY_OPTIONS[0]);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);

  const [resolutionMode, setResolutionMode] = useState<"720p" | "1080p" | "4K">("720p");
  const [dynamicRange, setDynamicRange] = useState<"Standard" | "HDR" | "Spatial">("Standard");
  const [durationSec, setDurationSec] = useState<number>(5);
  const [aspectRatio, setAspectRatio] = useState<string>("16:9");
  const [outputCount, setOutputCount] = useState<number>(1);
  const [cameraMotion, setCameraMotion] = useState<string>("Auto");

  const [prompt, setPrompt] = useState("");
  const [activeFeedTab, setActiveFeedTab] = useState("Recommended");
  const [feedSearch, setFeedSearch] = useState("");
  const [previewSample, setPreviewSample] = useState<VideoSampleItem | null>(null);

  const settingsRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false);
      }
      if (modeRef.current && !modeRef.current.contains(e.target as Node)) {
        setShowModeMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLaunchGenerate = () => {
    const normalizedRatio = aspectRatio === "Auto" ? "16:9" : aspectRatio;
    const mappedCamera = cameraMotion === "FPV Orbit" ? "FPV Drone" : cameraMotion;
    const params = new URLSearchParams({
      mode: selectedModality.id,
      ratio: normalizedRatio,
      res: resolutionMode,
      duration: durationSec.toString(),
      count: outputCount.toString(),
      camera: mappedCamera,
      ...(prompt.trim() ? { prompt: prompt.trim() } : {}),
    });
    router.push(`/studio?${params.toString()}`);
  };

  const filteredSamples = VIDEO_SAMPLES.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(feedSearch.toLowerCase()) ||
      item.prompt.toLowerCase().includes(feedSearch.toLowerCase()) ||
      item.creator.toLowerCase().includes(feedSearch.toLowerCase()) ||
      item.tag.toLowerCase().includes(feedSearch.toLowerCase());

    if (!matchesSearch) return false;
    if (activeFeedTab === "Recommended") return true;
    if (activeFeedTab === "Cinema") {
      return ["Cinema 4K", "Dolly In", "Hyperlapse"].includes(item.tag);
    }
    if (activeFeedTab === "Aerial & VFX") {
      return ["Drone Rig", "Macro VFX"].includes(item.tag);
    }
    if (activeFeedTab === "Nature & Slow-Mo") {
      return ["Slow-Mo", "Dolly In"].includes(item.tag);
    }
    return true;
  });

  const ActiveModeIcon = selectedModality.icon;
  const isImageOnly = selectedModality.id === "t2i" || selectedModality.id === "a2i";

  return (
    <div className="flex min-h-screen w-full bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* LEFT FIXED SLIM ICON SIDEBAR */}
      <aside className="sticky top-0 z-40 hidden h-screen w-[72px] shrink-0 flex-col items-center justify-between border-r border-[#DDCAAF]/10 bg-[#050507] py-4 sm:flex">
        <div className="flex flex-col items-center gap-6">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1393CB]/40 bg-[#1393CB]/10 transition hover:border-[#1393CB]"
            title="GRUMAN AI"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 6L12 12L4 18M20 6L12 12L20 18"
                stroke="#1393CB"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>

          <nav className="flex flex-col items-center gap-2">
            {[
              { name: "Home", icon: Home, href: "/workspace", active: true },
              { name: "Generate", icon: Sparkles, href: "/studio", active: false },
              { name: "Canvas", icon: LayoutGrid, href: "/studio?mode=t2i", active: false },
              { name: "Assets", icon: FolderOpen, href: "/assets", active: false },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition ${
                    item.active
                      ? "bg-[#1393CB]/15 text-[#1393CB]"
                      : "text-neutral-400 hover:bg-white/5 hover:text-[#DDCAAF]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-3">
          <Link
            href="/studio"
            className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400 transition hover:text-[#DDCAAF]"
          >
            <Code2 className="h-4 w-4" />
            <span>API</span>
          </Link>

          <AccountPopover onOpenCredits={() => setShowCreditsModal(true)} />

          <button
            type="button"
            onClick={() => setShowCreditsModal(true)}
            className="w-13 rounded-xl border border-[#6D2C15] bg-[#6D2C15]/25 py-1.5 text-center transition hover:border-[#1393CB]"
            title="Top Up Credits (Prototype Local Balance)"
          >
            <p className="text-[9px] text-[#DDCAAF]/80">
              {user && user.credits > 0 ? "Credits" : "Sample"}
            </p>
            <p className="text-[10px] font-bold text-[#1393CB]">
              {user
                ? user.credits > 0
                  ? `${user.credits} Cr`
                  : `${user.freeImageSampleLeft} Left`
                : "1 Free"}
            </p>
          </button>
        </div>
      </aside>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-around border-t border-[#DDCAAF]/15 bg-[#050507]/95 py-2 backdrop-blur-xl sm:hidden">
        <Link href="/workspace" className="flex flex-col items-center gap-0.5 text-[10px] font-semibold text-[#1393CB]">
          <Home className="h-4 w-4" />
          <span>Home</span>
        </Link>
        <Link href="/studio" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <Sparkles className="h-4 w-4" />
          <span>Studio</span>
        </Link>
        <Link href="/assets" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <FolderOpen className="h-4 w-4" />
          <span>Assets</span>
        </Link>
        <button
          type="button"
          onClick={() => setShowCreditsModal(true)}
          className="flex flex-col items-center gap-0.5 text-[10px] font-bold text-[#DDCAAF]"
        >
          <span>{user && user.credits > 0 ? `${user.credits} Cr` : "1 Free"}</span>
          <span className="text-[9px] text-neutral-500">Credits</span>
        </button>
      </nav>

      {/* MAIN FULL-WIDTH WORKSPACE AREA */}
      <div
        className="relative flex min-w-0 flex-1 flex-col overflow-x-hidden pb-16 sm:pb-0"
        style={{
          background:
            "radial-gradient(120% 70% at 50% -10%, rgba(19, 147, 203, 0.34) 0%, rgba(109, 44, 21, 0.30) 38%, rgba(12, 12, 16, 0.96) 72%, #030305 100%)",
        }}
      >
        {/* Layered Aurora Glows & Fine 16px Blueprint Micro-Grid */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -top-28 left-1/2 h-[460px] w-[880px] -translate-x-1/2 rounded-full opacity-55 blur-[110px]"
            style={{
              background:
                "radial-gradient(circle, rgba(19, 147, 203, 0.55) 0%, rgba(19, 147, 203, 0.12) 55%, transparent 75%)",
            }}
          />
          <div
            className="absolute top-12 -right-24 h-[440px] w-[620px] rounded-full opacity-50 blur-[120px]"
            style={{
              background:
                "radial-gradient(circle, rgba(221, 202, 175, 0.28) 0%, rgba(109, 44, 21, 0.55) 45%, transparent 75%)",
            }}
          />
          <div
            className="absolute top-24 -left-24 h-[380px] w-[520px] rounded-full opacity-40 blur-[120px]"
            style={{
              background:
                "radial-gradient(circle, rgba(109, 44, 21, 0.55) 0%, rgba(19, 147, 203, 0.18) 55%, transparent 80%)",
            }}
          />
          <div
            className="absolute inset-0 opacity-[0.10]"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(19, 147, 203, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(221, 202, 175, 0.35) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
              maskImage: "radial-gradient(ellipse 85% 60% at 50% 15%, #000 35%, transparent 100%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 85% 60% at 50% 15%, #000 35%, transparent 100%)",
            }}
          />
        </div>

        {/* CENTER HERO COMMAND CONSOLE */}
        <section className="relative z-30 flex flex-col items-center px-6 pt-12 pb-10">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#DDCAAF] uppercase">
            GRUMAN AI
          </p>
          <h1 className="mt-1.5 text-center text-3xl font-bold tracking-tight text-white sm:text-4xl">
            You call the shots
          </h1>

          {/* Floating Glass Command Box */}
          <div className="mt-7 w-full max-w-4xl rounded-2xl border border-[#DDCAAF]/20 bg-[#111114]/90 p-3.5 shadow-[0_20px_70px_rgba(0,0,0,0.85)] backdrop-blur-xl">
            <div className="flex items-start gap-3">
              <Link
                href="/studio?mode=i2v"
                title="Upload Reference Image or Audio"
                className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-[#DDCAAF]/15 bg-black/70 text-neutral-400 transition hover:border-[#1393CB] hover:text-[#1393CB]"
              >
                <Plus className="h-5 w-5" />
                <span className="mt-0.5 text-[9px]">Ref</span>
              </Link>

              <div className="relative flex-1">
                {(() => {
                  const match = prompt.match(/(?:^|\s)(@[a-zA-Z0-9_]*)$/);
                  if (!match) return null;
                  return (
                    <PromptReferenceDropdown
                      query={match[1]}
                      onSelect={(tag) => {
                        setPrompt((prev) =>
                          prev.replace(/(?:^|\s)(@[a-zA-Z0-9_]*)$/, (m) =>
                            m.startsWith(" ") ? ` ${tag} ` : `${tag} `
                          )
                        );
                      }}
                    />
                  );
                })()}

                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe your scene or type @ to tag assets..."
                  rows={3}
                  className="w-full resize-none bg-transparent text-sm text-white placeholder-neutral-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Bottom Control Bar inside Prompt Box */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#DDCAAF]/10 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* 1. Modality Dropdown */}
                <div className="relative" ref={modeRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowModeMenu(!showModeMenu);
                      setShowSettingsMenu(false);
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-[#DDCAAF]/15 bg-black/80 px-3 py-1.5 text-xs font-medium text-white transition hover:border-[#1393CB]"
                  >
                    <ActiveModeIcon className="h-3.5 w-3.5 text-[#1393CB]" />
                    <span>{selectedModality.label}</span>
                    <ChevronDown className="h-3 w-3 text-neutral-400" />
                  </button>

                  {showModeMenu && (
                    <div className="absolute top-full left-0 z-50 mt-2 w-52 rounded-xl border border-[#DDCAAF]/20 bg-[#121216] p-1.5 shadow-2xl">
                      {MODALITY_OPTIONS.map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedModality(m);
                              setShowModeMenu(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                              selectedModality.id === m.id
                                ? "bg-[#1393CB] font-semibold text-black"
                                : "text-neutral-300 hover:bg-white/5"
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Icon className="h-3.5 w-3.5" />
                              {m.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Engine Pill */}
                <span className="flex items-center gap-1.5 rounded-lg border border-[#DDCAAF]/10 bg-black/60 px-3 py-1.5 text-xs text-[#DDCAAF]">
                  <Layers className="h-3.5 w-3.5 text-[#1393CB]" />
                  {selectedModality.engine}
                </span>

                {/* 3. Detailed Parameter Pill */}
                <div className="relative" ref={settingsRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsMenu(!showSettingsMenu);
                      setShowModeMenu(false);
                    }}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      showSettingsMenu
                        ? "border-[#1393CB] bg-[#1393CB]/15 text-white"
                        : "border-[#DDCAAF]/15 bg-black/75 text-neutral-200 hover:border-[#DDCAAF]/40"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#1393CB]" />
                    <span>
                      {resolutionMode}
                      {!isImageOnly ? ` • ${durationSec}s` : ""} • {aspectRatio} • {outputCount}
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 text-neutral-400 transition-transform ${
                        showSettingsMenu ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showSettingsMenu && (
                    <div className="absolute top-full left-0 z-50 mt-2.5 w-[310px] rounded-2xl border border-[#DDCAAF]/20 bg-[#141418]/98 p-4 shadow-[0_25px_70px_rgba(0,0,0,0.95)] backdrop-blur-2xl sm:w-[370px]">
                      <div>
                        <label className="mb-2 block text-[11px] font-medium text-neutral-400">
                          Mode
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(["720p", "1080p", "4K"] as const).map((res) => {
                            const active = resolutionMode === res;
                            return (
                              <button
                                key={res}
                                type="button"
                                onClick={() => setResolutionMode(res)}
                                className={`relative rounded-lg border py-2 text-xs font-semibold transition ${
                                  active
                                    ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                                    : "border-[#DDCAAF]/10 bg-[#1C1C22] text-neutral-400 hover:text-white"
                                }`}
                              >
                                {res}
                                {res !== "720p" && (
                                  <span className="absolute top-0.5 right-1 rounded bg-[#6D2C15] px-1 text-[8px] font-bold text-[#DDCAAF]">
                                    PRO
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-3.5">
                        <label className="mb-2 block text-[11px] font-medium text-neutral-400">
                          Dynamic Range
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(["Standard", "HDR", "Spatial"] as const).map((dr) => {
                            const active = dynamicRange === dr;
                            return (
                              <button
                                key={dr}
                                type="button"
                                onClick={() => setDynamicRange(dr)}
                                className={`relative rounded-lg border py-2 text-xs font-semibold transition ${
                                  active
                                    ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                                    : "border-[#DDCAAF]/10 bg-[#1C1C22] text-neutral-400 hover:text-white"
                                }`}
                              >
                                {dr}
                                {dr !== "Standard" && (
                                  <span className="absolute top-0.5 right-1 rounded bg-[#6D2C15] px-1 text-[8px] font-bold text-[#DDCAAF]">
                                    PRO
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {!isImageOnly && (
                        <div className="mt-3.5">
                          <div className="mb-1.5 flex items-center justify-between">
                            <label className="text-[11px] font-medium text-neutral-400">
                              Duration
                            </label>
                            <span className="text-[10px] text-[#DDCAAF]">3s – 30s</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1">
                              <input
                                type="range"
                                min={3}
                                max={30}
                                value={durationSec}
                                onChange={(e) => setDurationSec(Number(e.target.value))}
                                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#26262E] accent-[#1393CB]"
                              />
                              <div className="mt-1 flex justify-between text-[9px] text-neutral-500">
                                <span>3</span>
                                <span>10</span>
                                <span>15</span>
                                <span>20</span>
                                <span>25</span>
                                <span>30</span>
                              </div>
                            </div>
                            <div className="flex items-center rounded-lg border border-[#DDCAAF]/15 bg-[#1C1C22] px-2.5 py-1.5">
                              <input
                                type="number"
                                min={3}
                                max={30}
                                value={durationSec}
                                onChange={(e) =>
                                  setDurationSec(Math.min(30, Math.max(3, Number(e.target.value) || 5)))
                                }
                                className="w-7 bg-transparent text-center text-xs font-bold text-white focus:outline-none"
                              />
                              <span className="text-[11px] text-neutral-400">s</span>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="mt-3.5">
                        <label className="mb-2 block text-[11px] font-medium text-neutral-400">
                          Ratio
                        </label>
                        <div className="grid grid-cols-7 gap-1.5">
                          {ASPECT_RATIOS.map((r) => {
                            const active = aspectRatio === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setAspectRatio(r.id)}
                                className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border py-2 transition ${
                                  active
                                    ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                                    : "border-[#DDCAAF]/10 bg-[#1C1C22] text-neutral-400 hover:text-white"
                                }`}
                              >
                                <span
                                  className={`rounded-[2px] border ${
                                    active ? "border-[#1393CB]" : "border-neutral-500"
                                  } ${r.isAuto ? "border-dashed" : ""}`}
                                  style={{ width: `${r.w}px`, height: `${r.h}px` }}
                                />
                                <span className="text-[10px] font-medium">{r.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedModality.id.includes("v") && (
                        <div className="mt-3.5">
                          <label className="mb-2 flex items-center gap-1 text-[11px] font-medium text-neutral-400">
                            <Camera className="h-3 w-3 text-[#1393CB]" />
                            Camera Motion
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {CAMERA_PRESETS.map((cam) => (
                              <button
                                key={cam}
                                type="button"
                                onClick={() => setCameraMotion(cam)}
                                className={`rounded-md border px-2.5 py-1 text-[10px] font-medium transition ${
                                  cameraMotion === cam
                                    ? "border-[#6D2C15] bg-[#6D2C15]/60 text-[#DDCAAF]"
                                    : "border-[#DDCAAF]/10 bg-[#1C1C22] text-neutral-400 hover:text-white"
                                }`}
                              >
                                {cam}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="mt-3.5">
                        <label className="mb-2 block text-[11px] font-medium text-neutral-400">
                          Output
                        </label>
                        <div className="grid grid-cols-4 gap-2">
                          {[1, 2, 3, 4].map((num) => {
                            const active = outputCount === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setOutputCount(num)}
                                className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                                  active
                                    ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                                    : "border-[#DDCAAF]/10 bg-[#1C1C22] text-neutral-400 hover:text-white"
                                }`}
                              >
                                {num}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Primary Electric Blue Generate CTA */}
              <button
                type="button"
                onClick={handleLaunchGenerate}
                className="flex items-center gap-2 rounded-xl bg-[#1393CB] px-6 py-2 text-xs font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.45)] transition hover:bg-[#1aa7e5]"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Generate
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-2 text-[11px] text-neutral-400">
            <span className="rounded bg-[#6D2C15]/60 px-1.5 py-0.5 text-[9px] font-bold text-[#DDCAAF]">
              NEW
            </span>
            <span>Multimodal Audio-to-Video & 4K Cinema Motion Engine Live</span>
          </div>
        </section>

        {/* FULL-WIDTH MIDDLE FEATURE BENTO ROW */}
        <section className="relative z-10 grid w-full grid-cols-1 gap-3.5 px-6 lg:grid-cols-12">
          <Link
            href="/studio"
            className="group relative flex min-h-[168px] flex-col justify-between overflow-hidden rounded-2xl border border-[#DDCAAF]/15 p-5 lg:col-span-3"
            style={{
              background:
                "linear-gradient(135deg, #062838 0%, #1393CB 48%, #6D2C15 100%)",
            }}
          >
            <div>
              <span className="text-[10px] font-bold tracking-widest text-white/80 uppercase">
                STUDIO ACCESS
              </span>
              <h2 className="mt-1.5 text-lg leading-snug font-bold text-white">
                GRUMAN AI Creators Studio
              </h2>
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-black/50 px-3.5 py-1.5 text-[11px] font-semibold text-[#DDCAAF] backdrop-blur-md transition group-hover:bg-black">
              Claim Free Sample →
            </span>
          </Link>

          <div className="flex flex-col justify-between rounded-2xl border border-[#DDCAAF]/15 bg-[#0C0C0F] p-4 lg:col-span-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-white">Skills</span>
              <Link href="/studio" className="text-[11px] text-neutral-400 hover:text-[#1393CB]">
                All ›
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SKILLS_PRESETS.map((skill) => {
                const Icon = skill.icon;
                return (
                  <Link
                    key={skill.name}
                    href={`/studio?prompt=${encodeURIComponent(skill.prompt)}`}
                    className="flex items-center gap-2 rounded-xl border border-[#DDCAAF]/10 bg-black/70 px-3 py-2.5 text-xs font-medium text-neutral-200 transition hover:border-[#1393CB] hover:text-white"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#1393CB]" />
                    <span>{skill.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6">
            {QUICK_TOOL_TILES.map((tile) => (
              <Link
                key={tile.id}
                href={`/studio?mode=${tile.id}`}
                className="group flex items-center gap-3.5 rounded-2xl border border-[#DDCAAF]/15 bg-[#0C0C0F] p-3 transition hover:border-[#1393CB]/60 hover:bg-[#121216]"
              >
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#DDCAAF]/15">
                  <img
                    src={tile.image}
                    alt={tile.title}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                  />
                  <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[9px] font-extrabold text-[#1393CB]">
                    {tile.tag}
                  </span>
                </div>

                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-white group-hover:text-[#1393CB]">
                    {tile.title}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-neutral-400">
                    {tile.subtitle}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* BOTTOM FULL-WIDTH COMMUNITY EXPLORE FEED */}
        <section className="relative z-10 mt-8 flex-1 px-6 pb-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              {["Recommended", "Cinema", "Aerial & VFX", "Nature & Slow-Mo"].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveFeedTab(tab)}
                  className={`text-xs font-semibold transition ${
                    activeFeedTab === tab
                      ? "text-white underline decoration-[#1393CB] decoration-2 underline-offset-8"
                      : "text-neutral-500 hover:text-[#DDCAAF]"
                  }`}
                >
                  {tab}
                </button>
              ))}

              <div className="relative ml-2">
                <input
                  type="text"
                  value={feedSearch}
                  onChange={(e) => setFeedSearch(e.target.value)}
                  placeholder="Search creations..."
                  className="w-44 rounded-lg border border-[#DDCAAF]/15 bg-[#0C0C0F] py-1.5 pr-8 pl-3 text-xs text-white placeholder-neutral-500 focus:border-[#1393CB] focus:outline-none sm:w-56"
                />
                <Search className="pointer-events-none absolute top-2 right-2.5 h-3.5 w-3.5 text-neutral-500" />
              </div>
            </div>

            <Link
              href="/studio"
              className="flex items-center gap-1.5 rounded-lg border border-[#DDCAAF]/20 bg-[#0C0C0F] px-3.5 py-1.5 text-xs font-semibold text-[#DDCAAF] transition hover:border-[#1393CB] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5 text-[#1393CB]" />
              Publish
            </Link>
          </div>

          {filteredSamples.length > 0 ? (
            <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
              {filteredSamples.map((sample) => (
                <SampleVideoCard
                  key={sample.id}
                  item={sample}
                  onPreview={(item) => setPreviewSample(item)}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#DDCAAF]/15 bg-[#0C0C0F]/80 py-14 text-center">
              <p className="text-sm font-bold text-white">No matching samples found</p>
              <p className="mt-1 text-xs text-neutral-400">
                Try clearing your search query or switching back to Recommended.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFeedSearch("");
                  setActiveFeedTab("Recommended");
                }}
                className="mt-4 flex items-center gap-1.5 rounded-xl border border-[#1393CB]/40 bg-[#1393CB]/15 px-4 py-2 text-xs font-semibold text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            </div>
          )}
        </section>
      </div>

      <SampleLightboxModal
        sample={previewSample}
        onClose={() => setPreviewSample(null)}
      />

      <CreditModal
        isOpen={showCreditsModal}
        onClose={() => setShowCreditsModal(false)}
      />
    </div>
  );
}