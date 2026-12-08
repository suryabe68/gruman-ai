"use client";

import React, { useState } from "react";
import {
  Play,
  ArrowRight,
  Sparkles,
  Image as ImageIcon,
  Video,
  Type,
  AudioLines,
  Mic,
  Film,
  Search,
  Wand2,
  Sliders,
} from "lucide-react";

const TOOLS = [
  {
    id: "t2i",
    title: "Text-to-Image",
    desc: "Generate photorealistic visuals & concept art from words.",
    icon: ImageIcon,
    badge: "Flux Pro",
    preview: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "i2v",
    title: "Image-to-Video",
    desc: "Animate static frames with cinematic camera motion.",
    icon: Film,
    badge: "Kling 1.6",
    preview: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "t2v",
    title: "Text-to-Video",
    desc: "Turn scripts into ultra-fluid 4K motion sequences.",
    icon: Type,
    badge: "4K HDR",
    preview: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "t2a",
    title: "Text-to-Audio",
    desc: "Create spatial soundscapes, SFX & studio voiceovers.",
    icon: AudioLines,
    badge: "Spatial",
    preview: "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "a2i",
    title: "Audio-to-Image",
    desc: "Transform music beats and voice moods into visual art.",
    icon: Mic,
    badge: "Beat-Sync",
    preview: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "a2v",
    title: "Audio-to-Video",
    desc: "Hyper-realistic lip-sync & audio-driven motion clips.",
    icon: Video,
    badge: "Lip-Sync",
    preview: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=800&auto=format&fit=crop",
  },
];

export default function GrumanLanding() {
  const [activeNav, setActiveNav] = useState("Home");
  const [selectedMode, setSelectedMode] = useState("Text-to-Video");
  const [prompt, setPrompt] = useState(
    "A lone traveler standing above golden clouds at dusk, cinematic dolly zoom, 4K"
  );

  return (
    <div className="min-h-screen bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* Subtle Ambient Glows matching Palette */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-40 right-1/4 h-[500px] w-[500px] rounded-full opacity-20 blur-[140px]"
          style={{ background: "radial-gradient(circle, #DDCAAF 0%, #6D2C15 60%, transparent 100%)" }}
        />
        <div
          className="absolute top-1/3 -left-32 h-[420px] w-[420px] rounded-full opacity-15 blur-[130px]"
          style={{ background: "radial-gradient(circle, #1393CB 0%, transparent 70%)" }}
        />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-[#DDCAAF]/10 bg-[#000000]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          {/* Brand Logo */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1393CB]/40 bg-[#1393CB]/10">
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
            <span className="text-xl font-bold tracking-wider text-white">
              GRUMAN <span className="text-[#1393CB]">AI</span>
            </span>
          </div>

          {/* Center Pill Nav */}
          <nav className="hidden items-center gap-1 rounded-full border border-[#DDCAAF]/15 bg-[#0A0A0C] p-1 md:flex">
            {["Home", "AI Studio", "Templates", "Pricing", "Explore"].map((item) => (
              <button
                key={item}
                onClick={() => setActiveNav(item)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-all ${
                  activeNav === item
                    ? "bg-[#1393CB] text-black font-semibold shadow-[0_0_20px_rgba(19,147,203,0.4)]"
                    : "text-neutral-300 hover:text-[#DDCAAF]"
                }`}
              >
                {item}
              </button>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <button
              aria-label="Search tools"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DDCAAF]/15 bg-[#0A0A0C] text-neutral-300 transition hover:border-[#1393CB] hover:text-white"
            >
              <Search className="h-4 w-4" />
            </button>
            <button className="rounded-full bg-[#DDCAAF] px-5 py-2 text-sm font-semibold text-black transition hover:bg-white">
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 mx-auto max-w-7xl px-6 pt-12 pb-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Hero Typography */}
          <div className="lg:col-span-6">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#6D2C15] bg-[#6D2C15]/30 px-4 py-1.5 text-xs font-medium tracking-wide text-[#DDCAAF]">
              <Sparkles className="h-3.5 w-3.5 text-[#1393CB]" />
              Next-Gen Multimodal AI Creative Studio
            </div>

            <h1 className="text-5xl leading-[1.08] font-bold tracking-tight sm:text-6xl">
              Turn Imagination <br />
              into{" "}
              <span className="bg-gradient-to-r from-[#1393CB] via-[#4BB6E6] to-[#DDCAAF] bg-clip-text text-transparent">
                Motion.
              </span>
            </h1>

            <p className="mt-6 max-w-lg text-base leading-relaxed text-neutral-400 sm:text-lg">
              Generate cinema-grade videos, hyper-real images, and spatial audio in one unified workspace powered by world-class generative models.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button className="group flex items-center gap-2 rounded-full bg-[#1393CB] px-7 py-3.5 text-sm font-bold text-black shadow-[0_0_30px_rgba(19,147,203,0.35)] transition hover:bg-[#19a5e3]">
                Start Creating
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              <button className="flex items-center gap-3 rounded-full border border-[#DDCAAF]/20 bg-[#0A0A0C] px-6 py-3.5 text-sm font-medium text-[#DDCAAF] transition hover:border-[#DDCAAF]/50">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#6D2C15]/60 text-[#DDCAAF]">
                  <Play className="h-3 w-3 fill-current" />
                </span>
                Watch Showreel
              </button>
            </div>
          </div>

          {/* Right Hero Visual Showcase */}
          <div className="relative lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-[#DDCAAF]/20 bg-[#0A0A0C] shadow-2xl">
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=1200&auto=format&fit=crop"
                alt="GRUMAN AI Visual Showcase"
                className="h-[430px] w-full object-cover object-center opacity-90"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(109,44,21,0.25) 65%, rgba(0,0,0,0.9) 100%)",
                }}
              />

              {/* Floating Video Preview Card (Inspired by your mockup) */}
              <div className="absolute right-5 bottom-5 left-5 flex items-center justify-between gap-4 rounded-2xl border border-[#DDCAAF]/25 bg-black/75 p-4 backdrop-blur-md sm:left-auto sm:w-80">
                <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-[#1393CB]/40">
                  <img
                    src="https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?q=80&w=500&auto=format&fit=crop"
                    alt="4K Motion Preview"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DDCAAF] text-black">
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#1393CB]/20 px-2 py-0.5 text-[10px] font-bold text-[#1393CB]">
                      4K • 60FPS
                    </span>
                    <span className="text-[11px] text-[#DDCAAF]">0:15</span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-white">
                    Cinematic Cloudscape Dolly
                  </p>
                  <p className="text-[11px] text-neutral-400">GRUMAN Motion v2</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Quick-Prompt Bar */}
        <div className="mt-14 rounded-2xl border border-[#DDCAAF]/20 bg-[#0A0A0C] p-4 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {[
              "Text-to-Image",
              "Text-to-Video",
              "Image-to-Video",
              "Text-to-Audio",
              "Audio-to-Image",
              "Audio-to-Video",
            ].map((mode) => (
              <button
                key={mode}
                onClick={() => setSelectedMode(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedMode === mode
                    ? "bg-[#1393CB] text-black font-semibold"
                    : "bg-black/60 text-neutral-400 hover:text-[#DDCAAF]"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Describe your ${selectedMode.toLowerCase()} creation...`}
              className="flex-1 rounded-xl border border-[#DDCAAF]/15 bg-black px-4 py-3 text-sm text-white placeholder-neutral-500 focus:border-[#1393CB] focus:outline-none"
            />
            <button className="flex items-center justify-center gap-2 rounded-xl bg-[#1393CB] px-6 py-3 text-sm font-bold text-black transition hover:bg-[#19a5e3]">
              <Wand2 className="h-4 w-4" />
              Generate
            </button>
          </div>
        </div>

        {/* All 6 Multimodal Tools Section */}
        <section className="mt-20">
          <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-widest text-[#DDCAAF] uppercase">
                <span className="h-[1px] w-6 bg-[#6D2C15]" />
                Powerful AI Suite
              </div>
              <h2 className="text-3xl font-bold sm:text-4xl">
                Create. Edit. <span className="text-[#1393CB]">Inspire.</span>
              </h2>
              <p className="mt-2 max-w-md text-sm text-neutral-400">
                Everything you need to transform text, images, and audio into production-ready media.
              </p>
            </div>

            <button className="inline-flex w-fit items-center gap-2 rounded-full bg-[#DDCAAF] px-5 py-2.5 text-xs font-bold text-black transition hover:bg-white">
              Open Full Studio
              <Sliders className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 6 Cards Grid */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map((tool) => {
              const IconComponent = tool.icon;
              return (
                <div
                  key={tool.id}
                  className="group relative overflow-hidden rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0C] transition-all duration-300 hover:-translate-y-1 hover:border-[#1393CB]/60"
                >
                  {/* Card Visual */}
                  <div className="relative h-44 w-full overflow-hidden">
                    <img
                      src={tool.preview}
                      alt={tool.title}
                      className="h-full w-full object-cover opacity-75 transition duration-500 group-hover:scale-105 group-hover:opacity-95"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C] via-[#0A0A0C]/40 to-transparent" />

                    {/* Top Icon & Model Tag */}
                    <div className="absolute top-3 right-3 left-3 flex items-center justify-between">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#1393CB]/40 bg-black/70 text-[#1393CB] backdrop-blur-md">
                        <IconComponent className="h-4 w-4" />
                      </div>
                      <span className="rounded-full border border-[#6D2C15] bg-black/75 px-2.5 py-1 text-[10px] font-semibold text-[#DDCAAF] backdrop-blur-md">
                        {tool.badge}
                      </span>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="flex items-end justify-between gap-3 p-5 pt-2">
                    <div>
                      <h3 className="text-lg font-bold text-white group-hover:text-[#1393CB] transition-colors">
                        {tool.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                        {tool.desc}
                      </p>
                    </div>
                    <button
                      aria-label={`Launch ${tool.title}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DDCAAF]/20 bg-black text-[#DDCAAF] transition group-hover:border-[#1393CB] group-hover:bg-[#1393CB] group-hover:text-black"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}