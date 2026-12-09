"use client";

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { Volume2, VolumeX, ChevronDown, Globe } from "lucide-react";

const HERO_PRESETS = [
  {
    prompt: "A pianist plays on a ship amid towering waves.",
    thumb: "https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?q=80&w=200&auto=format&fit=crop",
  },
  {
    prompt: "A lone astronaut walking across golden desert dunes at dusk, 4K.",
    thumb: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?q=80&w=200&auto=format&fit=crop",
  },
  {
    prompt: "Neon cyberpunk rain reflecting on midnight Tokyo streets, anamorphic.",
    thumb: "https://images.unsplash.com/photo-1542051841857-5f90071e7989?q=80&w=200&auto=format&fit=crop",
  },
];

const LANGUAGES = ["English", "தமிழ்", "हिन्दी", "日本語", "Español"];

export default function GrumanLandingPage() {
  const router = useRouter();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [promptText, setPromptText] = useState(HERO_PRESETS[0].prompt);
  const [activeThumb, setActiveThumb] = useState(HERO_PRESETS[0].thumb);
  const [isMuted, setIsMuted] = useState(true);
  const [language, setLanguage] = useState("English");
  const [showLangMenu, setShowLangMenu] = useState(false);

  // Redirect logic: Not logged in -> /auth, Logged in -> /workspace
  const handleEnterApp = (customPrompt?: string) => {
    const finalPrompt = customPrompt ?? promptText;
    const targetUrl = finalPrompt
      ? `/workspace?prompt=${encodeURIComponent(finalPrompt)}`
      : "/workspace";

    if (!user) {
      router.push(`/auth?redirect=${encodeURIComponent(targetUrl)}`);
    } else {
      router.push(targetUrl);
    }
  };

  const toggleAudio = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#000000] text-white select-none">
      {/* FULL-SCREEN EDGE-TO-EDGE AI CINEMA VIDEO BACKGROUND */}
      <video
        ref={videoRef}
        autoPlay
        loop
        muted={isMuted}
        playsInline
        poster="https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1920&auto=format&fit=crop"
        className="absolute inset-0 h-full w-full object-cover"
      >
        <source
          src="https://assets.mixkit.co/videos/preview/mixkit-waves-in-the-water-1164-large.mp4"
          type="video/mp4"
        />
      </video>

      {/* Dark Cinema Vignette Overlay for Sharp Text Contrast */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.68) 75%, rgba(0,0,0,0.88) 100%)",
        }}
      />

      {/* TOP NAVIGATION BAR (Matches Kling AI Layout) */}
      <header className="relative z-30 flex items-center justify-between px-6 py-5 lg:px-12">
        {/* Brand Logo: GRUMAN AI */}
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#1393CB]/60 bg-black/40 backdrop-blur-md">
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
            GRUMAN <span className="text-[#1393CB]">AI</span>
          </span>
        </button>

        {/* Center Navigation Links */}
        <nav className="hidden items-center gap-7 text-xs font-medium text-white/85 md:flex lg:gap-9">
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            Creative Studio
          </button>
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            API
          </button>
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            Resources
          </button>
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            About Us
          </button>
          <button
            type="button"
            onClick={() => handleEnterApp()}
            className="transition hover:text-[#1393CB]"
          >
            Download
          </button>
        </nav>

        {/* Right Controls: Language Dropdown + Try Now Pill */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowLangMenu(!showLangMenu)}
              className="flex items-center gap-1.5 text-xs font-medium text-white/90 transition hover:text-[#DDCAAF]"
            >
              <Globe className="h-3.5 w-3.5 text-[#1393CB]" />
              <span>{language}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>

            {showLangMenu && (
              <div className="absolute right-0 mt-2 w-32 overflow-hidden rounded-xl border border-[#DDCAAF]/20 bg-[#0A0A0E]/95 py-1 shadow-2xl backdrop-blur-xl">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setLanguage(lang);
                      setShowLangMenu(false);
                    }}
                    className={`block w-full px-3.5 py-2 text-left text-xs transition ${
                      language === lang
                        ? "bg-[#1393CB]/20 font-bold text-[#1393CB]"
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
            onClick={() => handleEnterApp()}
            className="rounded-full border border-white/80 bg-black/30 px-5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:border-[#1393CB] hover:bg-[#1393CB] hover:text-black"
          >
            {user ? "Open Studio" : "Try Now"}
          </button>
        </div>
      </header>

      {/* CENTER HERO TITLE & GLASS PROMPT BAR */}
      <main className="relative z-20 flex h-[calc(100vh-140px)] flex-col items-center justify-center px-4 text-center">
        <h1 className="font-display text-5xl font-bold tracking-wide text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.85)] sm:text-6xl md:text-7xl">
          All-New Gruman 4.0
        </h1>

        <p className="mt-3 text-base font-medium tracking-wide text-[#DDCAAF] drop-shadow sm:text-xl">
          You call the shots
        </p>

        {/* Glassmorphism Prompt Input Pill (Clicking redirects to Login -> Workspace) */}
        <div
          onClick={() => handleEnterApp()}
          className="group mt-8 flex w-full max-w-2xl cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/25 bg-white/12 p-2 pl-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl transition-all duration-300 hover:border-[#1393CB] hover:bg-white/16"
        >
          {/* Left Sample Reference Thumbnail */}
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/20">
            <img
              src={activeThumb}
              alt="Prompt scene"
              className="h-full w-full object-cover"
            />
          </div>

          {/* Vertical Divider */}
          <span className="h-5 w-[1px] shrink-0 bg-white/25" />

          {/* Interactive Text Box (Clicking triggers Login redirect) */}
          <input
            type="text"
            readOnly
            value={promptText}
            onClick={(e) => {
              e.stopPropagation();
              handleEnterApp();
            }}
            placeholder="Describe your scene..."
            className="w-full cursor-pointer bg-transparent text-xs font-medium text-white placeholder-white/70 focus:outline-none sm:text-sm"
          />

          {/* Create Now Solid Pill Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleEnterApp();
            }}
            className="shrink-0 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-black shadow-md transition group-hover:bg-[#1393CB] group-hover:text-black sm:text-sm"
          >
            Create Now
          </button>
        </div>

        {/* Subtle Quick Prompt Switcher Dots */}
        <div className="mt-4 flex items-center gap-2">
          {HERO_PRESETS.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setPromptText(item.prompt);
                setActiveThumb(item.thumb);
              }}
              className={`h-1.5 rounded-full transition-all ${
                promptText === item.prompt
                  ? "w-6 bg-[#1393CB]"
                  : "w-1.5 bg-white/40 hover:bg-white/75"
              }`}
              title={item.prompt}
            />
          ))}
        </div>
      </main>

      {/* BOTTOM RIGHT AUDIO MUTE/UNMUTE CONTROL */}
      <button
        type="button"
        onClick={toggleAudio}
        aria-label={isMuted ? "Unmute background video" : "Mute background video"}
        className="fixed right-6 bottom-6 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white/85 backdrop-blur-md transition hover:border-[#1393CB] hover:text-[#1393CB]"
      >
        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
    </div>
  );
}