"use client";

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { Volume2, VolumeX, Sparkles } from "lucide-react";
import NavbarMegaMenu from "@/components/NavbarMegaMenu";
import LandingSections from "@/components/LandingSections";

const HERO_PRESETS = [
  {
    prompt: "A pianist plays on a ship amid towering waves.",
    thumb:
      "https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?q=80&w=200&auto=format&fit=crop",
  },
  {
    prompt: "A lone astronaut walking across golden desert dunes at dusk, 4K.",
    thumb:
      "https://images.unsplash.com/photo-1509316785289-025f5b846b35?q=80&w=200&auto=format&fit=crop",
  },
  {
    prompt: "Neon cyberpunk rain reflecting on midnight Tokyo streets, anamorphic.",
    thumb:
      "https://images.unsplash.com/photo-1542051841857-5f90071e7989?q=80&w=200&auto=format&fit=crop",
  },
];

export default function GrumanLandingPage() {
  const router = useRouter();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [promptText, setPromptText] = useState(HERO_PRESETS[0].prompt);
  const [activeThumb, setActiveThumb] = useState(HERO_PRESETS[0].thumb);
  const [isMuted, setIsMuted] = useState(true);
  const [language, setLanguage] = useState("English");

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
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#050508] text-white select-none">
      {/* 1. FULL-SCREEN HERO SECTION (100vh) */}
      <div className="relative h-screen w-full overflow-hidden bg-[#000000]">
        {/* FULL-SCREEN AI CINEMA VIDEO BACKGROUND */}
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

        {/* Cinema Vignette + Subtle Electric Pink & Cyan Rim Glow */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 45%, rgba(255,54,166,0.12) 0%, rgba(19,147,203,0.10) 35%, rgba(0,0,0,0.72) 78%, rgba(5,5,8,0.95) 100%)",
          }}
        />

        {/* HOVER MEGA-MENU NAVIGATION BAR */}
        <NavbarMegaMenu
          user={user}
          onEnterApp={handleEnterApp}
          language={language}
          setLanguage={setLanguage}
        />

        {/* CENTER HERO TITLE & GLASS PROMPT BAR */}
        <main className="relative z-20 flex h-[calc(100vh-140px)] flex-col items-center justify-center px-4 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#89F336]/40 bg-black/45 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#DDCAAF] backdrop-blur-md">
            <Sparkles className="h-3 w-3 text-[#89F336]" />
            <span>ZERO-LOSS MULTIMODAL STUDIO</span>
          </div>

          <h1 className="font-display text-5xl font-bold tracking-wide text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.85)] sm:text-6xl md:text-7xl">
            All-New{" "}
            <span className="text-[#1393CB]">Gruman </span>
            <span className="text-[#89F336] [text-shadow:0_0_35px_rgba(19,147,203,0.55)]">AI</span>
          </h1>

          <p className="mt-3 text-base font-medium tracking-wide text-[#DDCAAF] drop-shadow sm:text-xl">
            You call the shots
          </p>

          {/* Glassmorphism Prompt Input Pill with Pink-Cyan Hover Border */}
          <div
            onClick={() => handleEnterApp()}
            className="group mt-8 flex w-full max-w-2xl cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/25 bg-black/45 p-2 pl-2.5 shadow-[0_20px_60px_rgba(255,54,166,0.18)] backdrop-blur-xl transition-all duration-300 hover:border-[#89F336] hover:bg-black/60"
          >
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[#89F336]/40">
              <img
                src={activeThumb}
                alt="Prompt scene"
                className="h-full w-full object-cover"
              />
            </div>

            <span className="h-5 w-[1px] shrink-0 bg-white/25" />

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

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleEnterApp();
              }}
              className="shrink-0 rounded-xl bg-gradient-to-r from-[#89F336] to-[#1393CB] px-5 py-2.5 text-xs font-extrabold text-black shadow-[0_0_25px_rgba(255,54,166,0.4)] transition group-hover:scale-[1.02] sm:text-sm"
            >
              Create Now
            </button>
          </div>

          {/* Quick Prompt Switcher Dots */}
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
                    ? "w-7 bg-gradient-to-r from-[#89F336] to-[#1393CB]"
                    : "w-1.5 bg-white/40 hover:bg-[#89F336]/75"
                }`}
                title={item.prompt}
              />
            ))}
          </div>
        </main>
      </div>

      {/* 2. SCROLLABLE FEATURES, API, RESOURCES & ABOUT US SECTIONS */}
      <LandingSections />

      {/* BOTTOM RIGHT AUDIO MUTE/UNMUTE CONTROL */}
      <button
        type="button"
        onClick={toggleAudio}
        aria-label={isMuted ? "Unmute background video" : "Mute background video"}
        className="fixed right-6 bottom-6 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[#89F336]/40 bg-black/60 text-white/90 backdrop-blur-md transition hover:border-[#89F336] hover:text-[#89F336]"
      >
        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
    </div>
  );
}