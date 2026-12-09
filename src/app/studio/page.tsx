"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import CreditModal from "@/components/CreditModal";
import {
  Home,
  Sparkles,
  LayoutGrid,
  FolderOpen,
  Image as ImageIcon,
  Film,
  Type,
  AudioLines,
  Mic,
  Video,
  Wand2,
  Download,
  Upload,
  Camera,
  Loader2,
  CheckCircle2,
  ArrowRight,
  SlidersHorizontal,
  X,
  Code2,
  User,
} from "lucide-react";

const MODES = [
  { id: "t2v", label: "Text-to-Video", icon: Video, engine: "GRUMAN 4.0", needsImage: false, needsAudio: false },
  { id: "i2v", label: "Image-to-Video", icon: Film, engine: "Kling 1.6 Pro", needsImage: true, needsAudio: false },
  { id: "t2i", label: "Text-to-Image", icon: ImageIcon, engine: "Flux.1 Pro", needsImage: false, needsAudio: false },
  { id: "t2a", label: "Text-to-Audio", icon: AudioLines, engine: "ElevenLabs SFX", needsImage: false, needsAudio: false },
  { id: "a2i", label: "Audio-to-Image", icon: Mic, engine: "Beat-Sync v2", needsImage: false, needsAudio: true },
  { id: "a2v", label: "Audio-to-Video", icon: Type, engine: "Sync Labs HD", needsImage: true, needsAudio: true },
];

const CAMERA_PREVIEW_IMG =
  "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=300&auto=format&fit=crop";

const CAMERA_MOTIONS = [
  { id: "Auto", label: "Auto", sub: "Smart AI", desc: "AI chooses best natural movement", anim: "" },
  { id: "Zoom In", label: "Zoom In", sub: "Push", desc: "Camera moves closer to subject", anim: "scale-100 group-hover:scale-150" },
  { id: "Zoom Out", label: "Zoom Out", sub: "Pull", desc: "Pulls back to reveal full scene", anim: "scale-135 group-hover:scale-100" },
  { id: "Pan Left", label: "Pan Left", sub: "Sweep L", desc: "Sweeps smoothly to the left", anim: "scale-125 group-hover:-translate-x-2" },
  { id: "Pan Right", label: "Pan Right", sub: "Sweep R", desc: "Sweeps smoothly to the right", anim: "scale-125 group-hover:translate-x-2" },
  { id: "Tilt Up", label: "Tilt Up", sub: "Rise", desc: "Rises upward from ground to sky", anim: "scale-125 group-hover:-translate-y-1.5" },
  { id: "360 Orbit", label: "360° Orbit", sub: "Arc", desc: "Circles around the main subject", anim: "scale-125 group-hover:rotate-12" },
  { id: "FPV Drone", label: "FPV Drone", sub: "Dynamic", desc: "High-speed dynamic aerial dive", anim: "scale-110 group-hover:scale-145 group-hover:-rotate-6" },
  { id: "Handheld", label: "Handheld", sub: "Organic", desc: "Raw documentary camera shake", anim: "scale-115 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" },
  { id: "Dolly Zoom", label: "Dolly Zoom", sub: "Vertigo", desc: "Intense background warp zoom", anim: "scale-105 group-hover:scale-150" },
];
const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "21:9"];
const RESOLUTIONS = ["720p", "1080p", "4K"];

interface GenerationItem {
  id: string;
  modeId: string;
  mode: string;
  prompt: string;
  type: "image" | "video" | "audio";
  url: string;
  specs: string;
}

function StudioContent() {
  const router = useRouter();
  const { user, consumeFreeSample, deductCredits, signOut } = useAuth();
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [modalReason, setModalReason] = useState<string | undefined>();
  const searchParams = useSearchParams();
  const [activeMode, setActiveMode] = useState(MODES[0]);
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [resolution, setResolution] = useState("1080p");
  const [cameraMotion, setCameraMotion] = useState("Dolly Zoom");
  const [durationSec, setDurationSec] = useState(5);
  const [outputCount, setOutputCount] = useState(1);

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Uploaded reference media states
  const [imageFileName, setImageFileName] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);

  const [currentResult, setCurrentResult] = useState<GenerationItem | null>(null);
  const [history, setHistory] = useState<GenerationItem[]>([]);

  // Sync URL query params passed from Home command box
  useEffect(() => {
    const urlMode = searchParams.get("mode");
    const urlPrompt = searchParams.get("prompt");
    const urlRatio = searchParams.get("ratio");
    const urlRes = searchParams.get("res");
    const urlDuration = searchParams.get("duration");
    const urlCount = searchParams.get("count");

    if (urlMode) {
      const found = MODES.find((m) => m.id === urlMode);
      if (found) setActiveMode(found);
    }
    if (urlPrompt) setPrompt(urlPrompt);
    if (urlRatio && ASPECT_RATIOS.includes(urlRatio)) setAspectRatio(urlRatio);
    if (urlRes && RESOLUTIONS.includes(urlRes)) setResolution(urlRes);
    if (urlDuration) setDurationSec(Number(urlDuration) || 5);
    if (urlCount) setOutputCount(Number(urlCount) || 1);
  }, [searchParams]);

  const handleFileRead = (file: File | undefined, type: "image" | "audio") => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (type === "image") {
        setImageFileName(file.name);
        setImageDataUrl(result);
      } else {
        setAudioFileName(file.name);
        setAudioDataUrl(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnimateImage = (imgUrl: string) => {
    const i2vMode = MODES.find((m) => m.id === "i2v")!;
    setActiveMode(i2vMode);
    setImageDataUrl(imgUrl);
    setImageFileName("Studio_KeyFrame.png");
    setPrompt("Smooth cinematic dolly push-in, subtle atmospheric light motion");
  };

  const handleGenerate = async () => {
    if (isGenerating) return;

    // 1. Mandatory Sign-In Gate
    if (!user) {
      router.push("/auth");
      return;
    }

    const creditCost = activeMode.id.includes("v")
      ? 15
      : activeMode.id.includes("a")
      ? 3
      : 2;

    const isFreeSampleEligible =
      activeMode.id === "t2i" && user.freeImageSampleLeft > 0;

    if (!isFreeSampleEligible && (user.credits || 0) < creditCost) {
      setModalReason(
        `${activeMode.label} requires ${creditCost} Credits (Your balance: ${
          user.credits || 0
        } Cr).`
      );
      setShowCreditsModal(true);
      return;
    }
    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: activeMode.id,
          prompt: prompt || `${activeMode.label} cinematic creation`,
          aspectRatio,
          resolution,
          cameraMotion,
          duration: durationSec.toString(),
          imageDataUrl,
          audioDataUrl,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Generation failed");
        setIsGenerating(false);
        return;
      }

      if (data.outputUrl) {
        const isImg = activeMode.id === "t2i" || activeMode.id === "a2i";
        const newItem: GenerationItem = {
          id: Date.now().toString(),
          modeId: activeMode.id,
          mode: activeMode.label,
          prompt: prompt || `${activeMode.label} preset`,
          type: data.type || (activeMode.id.includes("v") ? "video" : activeMode.id === "t2a" ? "audio" : "image"),
          url: data.outputUrl,
          specs: `${resolution}${!isImg ? ` • ${durationSec}s` : ""} • ${aspectRatio}`,
        };

        setCurrentResult(newItem);
        setHistory((prev) => [newItem, ...prev]);
        if (isFreeSampleEligible) {
          consumeFreeSample();
        } else {
          deductCredits(creditCost);
        }
      }
    } catch {
      setErrorMsg("Network error while connecting to GRUMAN Engine.");
    } finally {
      setIsGenerating(false);
    }
  };

  const isImageOnly = activeMode.id === "t2i" || activeMode.id === "a2i";

  return (
    <div className="flex min-h-screen w-full bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* LEFT FIXED SLIM ICON SIDEBAR (Matches Home Page) */}
      <aside className="sticky top-0 z-40 flex h-screen w-[72px] shrink-0 flex-col items-center justify-between border-r border-[#DDCAAF]/10 bg-[#050507] py-4">
        <div className="flex flex-col items-center gap-6">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1393CB]/40 bg-[#1393CB]/10 transition hover:border-[#1393CB]"
            title="GRUMAN AI Home"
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
            <Link
              href="/"
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <Home className="h-4 w-4" />
              <span>Home</span>
            </Link>

            <div className="flex w-14 flex-col items-center gap-1 rounded-xl bg-[#1393CB]/15 py-2 text-[10px] font-medium text-[#1393CB]">
              <Sparkles className="h-4 w-4" />
              <span>Generate</span>
            </div>

            <button
              type="button"
              onClick={() => setActiveMode(MODES[2])}
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Canvas</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (history.length > 0) setCurrentResult(history[0]);
              }}
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Assets</span>
            </button>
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

          {user ? (
            <button
              type="button"
              onClick={signOut}
              title="Click to Sign Out"
              className="flex w-13 flex-col items-center justify-center rounded-xl border border-[#1393CB]/50 bg-[#1393CB]/15 py-2 text-[10px] font-bold text-white transition hover:border-red-400"
            >
              <span className="mb-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1393CB] text-[10px] font-extrabold text-black">
                {user.name[0]}
              </span>
              <span className="max-w-[46px] truncate">{user.name}</span>
            </button>
          ) : (
            <Link
              href="/auth"
              className="flex w-13 flex-col items-center justify-center rounded-xl border border-[#DDCAAF]/20 bg-[#0D0D10] py-2 text-[10px] font-semibold text-[#DDCAAF] transition hover:border-[#1393CB] hover:text-white"
            >
              <User className="mb-0.5 h-3.5 w-3.5 text-[#1393CB]" />
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              setModalReason(undefined);
              setShowCreditsModal(true);
            }}
            className="w-13 rounded-xl border border-[#6D2C15] bg-[#6D2C15]/25 py-1.5 text-center transition hover:border-[#1393CB]"
            title="Top Up Credits"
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

      {/* STUDIO WORKSPACE SPLIT */}
      <div className="flex min-w-0 flex-1 flex-col lg:flex-row">
        {/* LEFT PARAMETER CONTROL PANEL */}
        <aside className="w-full shrink-0 border-b border-[#DDCAAF]/12 bg-[#08080B] p-5 lg:h-screen lg:w-[390px] lg:overflow-y-auto lg:border-r lg:border-b-0">
          {/* Header */}
          <div className="mb-5 flex items-center justify-between border-b border-[#DDCAAF]/10 pb-3.5">
            <div>
              <h1 className="text-xl font-bold tracking-wider text-white uppercase">
                GRUMAN <span className="text-[#1393CB]">STUDIO</span>
              </h1>
              <p className="text-[11px] text-neutral-400">Multimodal Generation Console</p>
            </div>
            <span className="font-mono rounded-md border border-[#6D2C15] bg-[#6D2C15]/30 px-2.5 py-1 text-[10px] font-bold text-[#DDCAAF]">
              {activeMode.engine}
            </span>
          </div>

          {/* 1. Modality Switcher Grid */}
          <div>
            <label className="mb-2 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
              Generation Modality
            </label>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((m) => {
                const Icon = m.icon;
                const isSelected = activeMode.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveMode(m);
                      setErrorMsg(null);
                    }}
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-medium transition ${
                      isSelected
                        ? "border-[#1393CB] bg-[#1393CB]/15 text-white shadow-[0_0_15px_rgba(19,147,203,0.18)]"
                        : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:border-[#DDCAAF]/30 hover:text-white"
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${isSelected ? "text-[#1393CB]" : "text-neutral-500"}`} />
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Reference Media Uploaders */}
          {activeMode.needsImage && (
            <div className="mt-4">
              <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Reference Frame
              </label>
              <div className="relative flex items-center justify-between rounded-xl border border-dashed border-[#DDCAAF]/25 bg-[#0D0D11] px-3.5 py-2.5 transition hover:border-[#1393CB]">
                <label className="flex flex-1 cursor-pointer items-center gap-3 overflow-hidden">
                  {imageDataUrl ? (
                    <img src={imageDataUrl} alt="Ref" className="h-9 w-9 rounded-lg object-cover" />
                  ) : (
                    <Upload className="h-4 w-4 shrink-0 text-[#1393CB]" />
                  )}
                  <span className="truncate text-xs text-neutral-300">
                    {imageFileName || "Upload PNG / JPG frame"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleFileRead(e.target.files?.[0], "image")}
                  />
                </label>
                {imageFileName ? (
                  <button
                    type="button"
                    onClick={() => {
                      setImageFileName(null);
                      setImageDataUrl(null);
                    }}
                    className="ml-2 text-neutral-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-neutral-600" />
                )}
              </div>
            </div>
          )}

          {activeMode.needsAudio && (
            <div className="mt-4">
              <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Reference Audio Track
              </label>
              <div className="relative flex items-center justify-between rounded-xl border border-dashed border-[#DDCAAF]/25 bg-[#0D0D11] px-3.5 py-2.5 transition hover:border-[#1393CB]">
                <label className="flex flex-1 cursor-pointer items-center gap-3 overflow-hidden">
                  <AudioLines className="h-4 w-4 shrink-0 text-[#1393CB]" />
                  <span className="truncate text-xs text-neutral-300">
                    {audioFileName || "Upload MP3 / WAV track"}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => handleFileRead(e.target.files?.[0], "audio")}
                  />
                </label>
                {audioFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioFileName(null);
                      setAudioDataUrl(null);
                    }}
                    className="ml-2 text-neutral-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 3. Creative Prompt Box */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Prompt
              </label>
              <span className="flex items-center gap-1 text-[10px] text-[#1393CB]">
                <Sparkles className="h-3 w-3" /> Director Mode
              </span>
            </div>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Describe your ${activeMode.label.toLowerCase()} scene...`}
              className="w-full rounded-xl border border-[#DDCAAF]/15 bg-[#0D0D11] p-3 text-xs leading-relaxed text-white placeholder-neutral-600 focus:border-[#1393CB] focus:outline-none"
            />
          </div>

          {/* 4. Resolution & Output Count */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Resolution
              </label>
              <div className="flex gap-1">
                {RESOLUTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setResolution(r)}
                    className={`font-mono flex-1 rounded-lg border py-1.5 text-[11px] font-bold transition ${
                      resolution === r
                        ? "border-[#1393CB] bg-[#1393CB] text-black"
                        : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Outputs
              </label>
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setOutputCount(num)}
                    className={`font-mono flex-1 rounded-lg border py-1.5 text-[11px] font-bold transition ${
                      outputCount === num
                        ? "border-[#1393CB] bg-[#1393CB] text-black"
                        : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 5. Aspect Ratio */}
          <div className="mt-4">
            <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
              Aspect Ratio
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {ASPECT_RATIOS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={`font-mono rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    aspectRatio === ratio
                      ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                      : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          {/* 6. Duration Slider & Camera Control (For Video / Audio) */}
          {!isImageOnly && (
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  Duration
                </label>
                <span className="font-mono text-xs font-bold text-[#1393CB]">{durationSec}s</span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#1D1D24] accent-[#1393CB]"
              />
            </div>
          )}

          {activeMode.id.includes("v") && (
            <div className="mt-5">
              {/* Header + Live Sleek Description Pill */}
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  <Camera className="h-3.5 w-3.5 text-[#FF36A6]" />
                  Camera Motion
                </label>
                <span className="truncate rounded-full border border-[#FF36A6]/30 bg-[#FF36A6]/10 px-2.5 py-0.5 text-[10px] font-medium text-[#DDCAAF]">
                  {CAMERA_MOTIONS.find((c) => c.id === cameraMotion)?.desc}
                </span>
              </div>

              {/* Elegant 2-Column Cinema Image Thumbnail Rig Cards */}
              <div className="grid grid-cols-2 gap-2">
                {CAMERA_MOTIONS.map((cam) => {
                  const active = cameraMotion === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => setCameraMotion(cam.id)}
                      className={`group relative flex items-center gap-2.5 overflow-hidden rounded-xl border p-2 text-left transition-all duration-300 ${
                        active
                          ? "border-[#FF36A6]/80 bg-gradient-to-r from-[#1393CB]/15 via-[#0F1016] to-[#FF36A6]/15 text-white shadow-[0_0_20px_rgba(255,54,166,0.18)]"
                          : "border-[#DDCAAF]/10 bg-[#0B0B0F] text-neutral-400 hover:border-[#DDCAAF]/30 hover:bg-[#111117] hover:text-white"
                      }`}
                    >
                      {/* Live Animated Cinema Thumbnail */}
                      <div
                        className={`relative h-9 w-12 shrink-0 overflow-hidden rounded-lg border transition-colors ${
                          active
                            ? "border-[#FF36A6]"
                            : "border-[#DDCAAF]/20 group-hover:border-[#1393CB]"
                        }`}
                      >
                        <img
                          src={CAMERA_PREVIEW_IMG}
                          alt={cam.label}
                          className={`h-full w-full object-cover transition-transform duration-700 ease-out ${cam.anim}`}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                      </div>

                      {/* Label + Sub-Tag */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold tracking-tight">
                            {cam.label}
                          </span>
                          {active && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF36A6] shadow-[0_0_6px_#FF36A6]" />
                          )}
                        </div>
                        <span
                          className={`font-mono block text-[9px] uppercase ${
                            active ? "text-[#1393CB]" : "text-neutral-500"
                          }`}
                        >
                          {cam.sub}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {errorMsg}
            </p>
          )}

          {/* Generate CTA */}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1393CB] py-3.5 text-sm font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.35)] transition hover:bg-[#1aa7e5] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Rendering {activeMode.label}...
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                Generate {activeMode.label}
              </>
            )}
          </button>
        </aside>

        {/* RIGHT CANVAS STAGE (With 16px Blueprint Grid + Cinema Glow) */}
        <main
          className="relative flex flex-1 flex-col justify-between p-6"
          style={{
            background:
              "radial-gradient(110% 70% at 50% 0%, rgba(19, 147, 203, 0.16) 0%, rgba(109, 44, 21, 0.14) 40%, #030305 100%)",
          }}
        >
          {/* Fine 16px Blueprint Grid */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.08]"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(19, 147, 203, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(221, 202, 175, 0.35) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          />

          {/* Top Canvas Status Bar */}
          <div className="relative z-10 mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#1393CB]" />
              <span className="font-mono text-xs text-neutral-300">
                STAGE • {resolution}
                {!isImageOnly ? ` • ${durationSec}S` : ""} • {aspectRatio} • {outputCount}X
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#DDCAAF]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#1393CB]" />
              <span>{activeMode.label}</span>
            </div>
          </div>

          {/* Center Output Viewport */}
          <div className="relative z-10 flex flex-1 items-center justify-center rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0E]/85 p-6 backdrop-blur-md">
            {isGenerating ? (
              <div className="flex flex-col items-center text-center">
                <div className="h-12 w-12 animate-spin rounded-full border-2 border-[#1393CB] border-t-transparent" />
                <p className="mt-4 text-sm font-semibold text-[#DDCAAF]">
                  GRUMAN Engine is rendering your scene...
                </p>
                <p className="font-mono mt-1 text-[11px] text-neutral-500">
                  {activeMode.engine} • {cameraMotion}
                </p>
              </div>
            ) : currentResult ? (
              <div className="flex w-full max-w-4xl flex-col items-center">
                <div className="relative w-full overflow-hidden rounded-xl border border-[#DDCAAF]/20 bg-black shadow-2xl">
                  {currentResult.type === "image" && (
                    <img
                      src={currentResult.url}
                      alt={currentResult.prompt}
                      className="max-h-[480px] w-full object-contain"
                    />
                  )}
                  {currentResult.type === "video" && (
                    <video
                      src={currentResult.url}
                      controls
                      autoPlay
                      loop
                      className="max-h-[480px] w-full object-contain"
                    />
                  )}
                  {currentResult.type === "audio" && (
                    <div className="flex flex-col items-center justify-center p-14">
                      <AudioLines className="mb-4 h-12 w-12 text-[#1393CB]" />
                      <audio src={currentResult.url} controls className="w-full max-w-md" />
                    </div>
                  )}
                </div>

                {/* Output Metadata & Pipeline Actions */}
                <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#6D2C15]/50 px-2 py-0.5 text-[10px] font-bold text-[#DDCAAF]">
                        {currentResult.mode}
                      </span>
                      <span className="font-mono text-[11px] text-[#1393CB]">
                        {currentResult.specs}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-neutral-400">{currentResult.prompt}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {currentResult.type === "image" && (
                      <button
                        type="button"
                        onClick={() => handleAnimateImage(currentResult.url)}
                        className="flex items-center gap-1.5 rounded-full border border-[#1393CB] bg-[#1393CB]/15 px-4 py-2 text-xs font-semibold text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
                      >
                        Animate to Video
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <a
                      href={currentResult.url}
                      download
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-full bg-[#DDCAAF] px-4 py-2 text-xs font-bold text-black transition hover:bg-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <div className="max-w-sm text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1393CB]/30 bg-[#1393CB]/10 text-[#1393CB]">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-2xl font-bold text-white uppercase">GRUMAN Canvas Ready</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
                  Configure your modality, resolution, and camera movement on the left, then click Generate.
                </p>
              </div>
            )}
          </div>

          {/* Session History Strip */}
          {history.length > 0 && (
            <div className="relative z-10 mt-4">
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Session Creations
              </p>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentResult(item)}
                    className="flex shrink-0 items-center gap-2.5 rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0E] px-3 py-2 text-left transition hover:border-[#1393CB]"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#1393CB]" />
                    <div>
                      <p className="text-xs font-semibold text-white">{item.mode}</p>
                      <p className="max-w-[140px] truncate text-[10px] text-neutral-400">
                        {item.prompt}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
      <CreditModal
        isOpen={showCreditsModal}
        onClose={() => setShowCreditsModal(false)}
        reason={modalReason}
      />
    </div>
  );
}

export default function GrumanStudio() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      <StudioContent />
    </Suspense>
  );
}