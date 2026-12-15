"use client";

import React, { useState, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import CreditModal from "@/components/CreditModal";
import PromptReferenceDropdown from "@/components/PromptReferenceDropdown";
import RadialVortexLoader from "@/components/RadialVortexLoader";
import ProAudioWaveform from "@/components/ProAudioWaveform";
import { loadVaultAssets, saveVaultAssets, AssetItem } from "@/lib/assetsStore";
import AccountPopover from "@/components/AccountPopover";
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
  ArrowRight,
  X,
  Code2,
  Lock,
  Unlock,
  RefreshCw,
  BookmarkPlus,
  Check,
  Maximize2,
  FastForward,
  Layers,
  Clock,
} from "lucide-react";

const MODES = [
  { id: "t2v", label: "Text-to-Video", icon: Video, engine: "GRUMAN Cinema 4.0", needsImage: false, needsAudio: false },
  { id: "i2v", label: "Image-to-Video", icon: Film, engine: "GRUMAN Motion Pro", needsImage: true, needsAudio: false },
  { id: "t2i", label: "Text-to-Image", icon: ImageIcon, engine: "GRUMAN Vision Flux", needsImage: false, needsAudio: false },
  { id: "t2a", label: "Text-to-Audio", icon: AudioLines, engine: "GRUMAN Sonic v2", needsImage: false, needsAudio: false },
  { id: "a2i", label: "Audio-to-Image", icon: Mic, engine: "GRUMAN Beat-Sync", needsImage: false, needsAudio: true },
  { id: "a2v", label: "Audio-to-Video", icon: Type, engine: "GRUMAN Lip-Sync HD", needsImage: true, needsAudio: true },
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

const VOICE_PERSONAS = [
  { id: "trailer", label: "Deep Trailer Narrator", tag: "VOICE • BASS" },
  { id: "commercial", label: "Warm Commercial", tag: "VOICE • STUDIO" },
  { id: "documentary", label: "Documentary Storyteller", tag: "VOICE • WARM" },
  { id: "promo_reels", label: "Energetic Promo / Reels", tag: "VOICE • PUNCHY" },
  { id: "foley_sfx", label: "Foley & Environmental SFX", tag: "SFX • 3D FOLEY" },
  { id: "ambient_score", label: "Cinematic Ambient Score", tag: "MUSIC • ORCHESTRAL" },
  { id: "cyber_sfx", label: "Neural Sub-Pulse FX", tag: "SFX • SPATIAL" },
];

const AUDIO_FORMATS = ["MP3 320k", "WAV 48k", "Spatial"];
const EMOTION_STYLES = ["Neutral", "Dramatic", "Whisper", "Energetic", "Calm"];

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
  seed: number;
  duration?: string;
}

function StudioContent() {
  const router = useRouter();
  const { user, consumeFreeSample, deductCredits } = useAuth();
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [modalReason, setModalReason] = useState<string | undefined>();
  const searchParams = useSearchParams();

  const [activeMode, setActiveMode] = useState(MODES[0]);
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("blurry, distorted anatomy, watermark, low bitrate");
  const [showAdvancedDrawer, setShowAdvancedDrawer] = useState(false);

  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [resolution, setResolution] = useState("1080p");
  const [audioFormat, setAudioFormat] = useState("WAV 48k");
  const [emotionStyle, setEmotionStyle] = useState("Neutral");
  const [cameraMotion, setCameraMotion] = useState("Dolly Zoom");
  const [voicePersona, setVoicePersona] = useState(VOICE_PERSONAS[0]);
  const [durationSec, setDurationSec] = useState(5);
  const [outputCount, setOutputCount] = useState(1);

  const [seed, setSeed] = useState<number>(482910);
  const [seedLocked, setSeedLocked] = useState<boolean>(false);

  const [startFrameName, setStartFrameName] = useState<string | null>(null);
  const [startFrameUrl, setStartFrameUrl] = useState<string | null>(null);
  const [endFrameName, setEndFrameName] = useState<string | null>(null);
  const [endFrameUrl, setEndFrameUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);

  // Real DOM media playback state
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const [isPlayingMedia, setIsPlayingMedia] = useState(false);
  const [mediaCurrentTime, setMediaCurrentTime] = useState(0);
  const [mediaRealDuration, setMediaRealDuration] = useState(0);

  const [savedToVaultToast, setSavedToVaultToast] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const [currentResult, setCurrentResult] = useState<GenerationItem | null>(null);
  const [history, setHistory] = useState<GenerationItem[]>([]);
  const currentSearch = searchParams.toString();

  const [previousSearch, setPreviousSearch] =
  useState<string | null>(null);

  if (previousSearch !== currentSearch) {
  setPreviousSearch(currentSearch);

  const urlMode = searchParams.get("mode");
  const urlPrompt = searchParams.get("prompt");
  const urlRatio = searchParams.get("ratio");
  const urlRes = searchParams.get("res");
  const urlDuration = searchParams.get("duration");
  const urlCount = searchParams.get("count");
  const urlCamera = searchParams.get("camera");

  if (urlMode) {
    const found = MODES.find((m) => m.id === urlMode);

    if (found) {
      setActiveMode(found);
    }
  }

  if (urlPrompt) {
    setPrompt(urlPrompt);
  }

  if (urlRatio && ASPECT_RATIOS.includes(urlRatio)) {
    setAspectRatio(urlRatio);
  }

  if (urlRes && RESOLUTIONS.includes(urlRes)) {
    setResolution(urlRes);
  }

  if (urlDuration) {
    setDurationSec(Number(urlDuration) || 5);
  }

  if (urlCount) {
    setOutputCount(Number(urlCount) || 1);
  }

  if (
    urlCamera &&
    CAMERA_MOTIONS.some((c) => c.id === urlCamera)
  ) {
    setCameraMotion(urlCamera);
  }
}

// Reset media playback metrics when the result changes
const [previousResult, setPreviousResult] =
  useState<GenerationItem | null>(null);

const [previousDuration, setPreviousDuration] =
  useState(durationSec);

if (
  previousResult !== currentResult ||
  previousDuration !== durationSec
) {
  setPreviousResult(currentResult);
  setPreviousDuration(durationSec);

  setMediaCurrentTime(0);
  setMediaRealDuration(durationSec);
  setIsPlayingMedia(currentResult?.type === "video");
}

  const handleToggleMediaPlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setIsPlayingMedia(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlayingMedia(false);
    }
  };

  const handleSeekMedia = (percent: number) => {
    const el = mediaRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const nextTime = (percent / 100) * el.duration;
    el.currentTime = nextTime;
    setMediaCurrentTime(nextTime);
  };

  const handleFileRead = (
    file: File | undefined,
    target: "startFrame" | "endFrame" | "audio"
  ) => {
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      setErrorMsg("Prototype upload limit is 3.5 MB per file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setErrorMsg(null);
      if (target === "startFrame") {
        setStartFrameName(file.name);
        setStartFrameUrl(result);
      } else if (target === "endFrame") {
        setEndFrameName(file.name);
        setEndFrameUrl(result);
      } else {
        setAudioFileName(file.name);
        setAudioDataUrl(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEnhancePrompt = () => {
    setIsEnhancing(true);
    setTimeout(() => {
      if (activeMode.id === "t2a") {
        const base = prompt.trim() || "Deep cinematic bass impact with atmospheric wind texture";
        setPrompt(
          `${base}, mastered at 48kHz 24-bit studio clarity, ${emotionStyle.toLowerCase()} delivery, rich spatial stereo depth`
        );
      } else {
        const base = prompt.trim() || "A futuristic lone traveler in a desert monolith landscape";
        const enhancements = [
          "shot on 35mm anamorphic lens",
          "volumetric rim lighting, atmospheric haze",
          "hyper-detailed textures, photorealistic cinema color grade, 24fps",
        ];
        const alreadyEnhanced = base.toLowerCase().includes("anamorphic");
        setPrompt(
          alreadyEnhanced
            ? `${base}, ultra-sharp IMAX framing, subtle lens flare, masterwork composition`
            : `${base}, ${enhancements.join(", ")}`
        );
      }
      setIsEnhancing(false);
    }, 300);
  };

  const handleAnimateImage = (imgUrl: string) => {
    const i2vMode = MODES.find((m) => m.id === "i2v")!;
    setActiveMode(i2vMode);
    setStartFrameUrl(imgUrl);
    setStartFrameName("Studio_KeyFrame_01.png");
    setPrompt("Smooth cinematic dolly push-in, subtle atmospheric light motion, 24fps");
  };

  const handleSaveOutputToVault = (item: GenerationItem) => {
    try {
      const existing = loadVaultAssets();
      const cleanSlug =
        item.prompt
          .replace(/@[a-zA-Z0-9_]+/g, "")
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
          .slice(0, 14) || "gruman_shot";
      const handle = `@${cleanSlug}_${Math.floor(10 + Math.random() * 89)}`;

      const newVaultAsset: AssetItem = {
        id: Date.now().toString(),
        title: item.prompt.slice(0, 32) || `${item.mode} Render`,
        handle,
        type: item.type,
        modeTag: `${item.modeId.toUpperCase()} • ${item.type === "audio" ? audioFormat : resolution}`,
        category: "creations",
        starred: true,
        url: item.url,
        prompt: item.prompt,
        date: "Just now",
      };

      saveVaultAssets([newVaultAsset, ...existing]);
      setSavedToVaultToast(handle);
      setTimeout(() => setSavedToVaultToast(null), 2800);
    } catch {
      setErrorMsg("Local browser storage quota reached. Delete older uploads in Assets Vault.");
    }
  };

  const triggerStageAction = (label: string) => {
    setActionToast(label);
    setTimeout(() => setActionToast(null), 2600);
  };

  const handleGenerate = async () => {
    if (isGenerating) return;

    if (!user) {
      router.push("/auth?redirect=/studio");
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
        `${activeMode.label} requires ${creditCost} Credits (Prototype local balance: ${
          user.credits || 0
        } Cr).`
      );
      setShowCreditsModal(true);
      return;
    }

    const activeSeed = seedLocked ? seed : Math.floor(100000 + Math.random() * 899999);
    if (!seedLocked) setSeed(activeSeed);

    setIsGenerating(true);
    setRenderProgress(18);
    setErrorMsg(null);

    const progressTimer = setInterval(() => {
      setRenderProgress((prev) => Math.min(prev + 8, 92));
    }, 350);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: activeMode.id,
          prompt: prompt || `${activeMode.label} cinematic creation`,
          negativePrompt,
          seed: activeSeed,
          aspectRatio: activeMode.id === "t2a" ? undefined : aspectRatio,
          resolution: activeMode.id === "t2a" ? audioFormat : resolution,
          voicePersona: activeMode.id === "t2a" ? voicePersona.id : undefined,
          emotionStyle: activeMode.id === "t2a" ? emotionStyle : undefined,
          cameraMotion,
          duration: durationSec.toString(),
          imageDataUrl: activeMode.id === "t2a" ? null : startFrameUrl,
          endImageDataUrl: activeMode.id === "t2a" ? null : endFrameUrl,
          audioDataUrl,
        }),
      });

      const data = await res.json();

    if (!res.ok) {
  setErrorMsg(
    typeof data?.error === "string"
      ? data.error
      : "Generation failed. Please try again."
  );
  return;
}

      if (
  typeof data?.outputUrl !== "string" ||
  !data.outputUrl.trim()
) {
  setErrorMsg(
    "Generation completed without a valid output. Please try again."
  );
  return;
}

      if (data.outputUrl) {
        setRenderProgress(100);
        const isImg = activeMode.id === "t2i" || activeMode.id === "a2i";
        const isPureAudio = activeMode.id === "t2a";
        const newItem: GenerationItem = {
          id: Date.now().toString(),
          modeId: activeMode.id,
          mode: activeMode.label,
          prompt: prompt || `${activeMode.label} preset`,
          type:
            data.type ||
            (activeMode.id.includes("v")
              ? "video"
              : activeMode.id === "t2a"
              ? "audio"
              : "image"),
          url: data.outputUrl,
          specs: isPureAudio
            ? `${audioFormat} • ${durationSec}s • ${emotionStyle}`
            : `${resolution}${!isImg ? ` • ${durationSec}s` : ""} • ${aspectRatio}`,
          seed: activeSeed,
          duration: !isImg ? `${durationSec}s` : undefined,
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
      setErrorMsg("Network error while connecting to local /api/generate endpoint.");
    } finally {
      clearInterval(progressTimer);
      setIsGenerating(false);
    }
  };

  const isImageOnly = activeMode.id === "t2i" || activeMode.id === "a2i";
  const isPureAudio = activeMode.id === "t2a";
  const showVisualFrameControls = !isImageOnly && !isPureAudio;
  const progressPercent =
    mediaRealDuration > 0
      ? Math.min(100, (mediaCurrentTime / mediaRealDuration) * 100)
      : 0;

  return (
    <div className="flex min-h-screen w-full bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* 1. LEFT FIXED SLIM ICON SIDEBAR */}
      <aside className="sticky top-0 z-40 hidden h-screen w-[72px] shrink-0 flex-col items-center justify-between border-r border-[#DDCAAF]/10 bg-[#050507] py-4 sm:flex">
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
              href="/workspace"
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <Home className="h-4 w-4" />
              <span>Home</span>
            </Link>

            <div className="flex w-14 flex-col items-center gap-1 rounded-xl bg-[#1393CB]/15 py-2 text-[10px] font-medium text-[#1393CB]">
              <Sparkles className="h-4 w-4" />
              <span>Studio</span>
            </div>

            <button
              type="button"
              onClick={() => setActiveMode(MODES[2])}
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Canvas</span>
            </button>

            <Link
              href="/assets"
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Assets</span>
            </Link>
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
            onClick={() => {
              setModalReason(undefined);
              setShowCreditsModal(true);
            }}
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
        <Link href="/workspace" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <Home className="h-4 w-4" />
          <span>Home</span>
        </Link>
        <Link href="/studio" className="flex flex-col items-center gap-0.5 text-[10px] font-semibold text-[#1393CB]">
          <Sparkles className="h-4 w-4" />
          <span>Studio</span>
        </Link>
        <Link href="/assets" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <FolderOpen className="h-4 w-4" />
          <span>Assets</span>
        </Link>
      </nav>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="flex min-w-0 flex-1 flex-col pb-14 sm:pb-0 xl:flex-row">
        {/* 2. LEFT DIRECTOR CONTROL PANEL */}
        <aside className="w-full shrink-0 border-b border-[#DDCAAF]/12 bg-[#08080B] p-5 xl:h-screen xl:w-[375px] xl:overflow-y-auto xl:border-r xl:border-b-0">
          <div className="mb-4 flex items-center justify-between border-b border-[#DDCAAF]/10 pb-3.5">
            <div>
              <h1 className="text-lg font-bold tracking-wider text-white uppercase">
                GRUMAN <span className="text-[#1393CB]">STUDIO</span>
              </h1>
              <p className="text-[11px] text-neutral-400">Multimodal Creation Suite</p>
            </div>
            <span className="font-mono rounded-md border border-[#1393CB]/40 bg-[#1393CB]/10 px-2.5 py-1 text-[10px] font-bold text-[#1393CB]">
              {activeMode.engine}
            </span>
          </div>

          {/* Modality Grid */}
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

          {/* Keyframe Locking: Only for Video & Audio-to-Video modes */}
          {showVisualFrameControls && (
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  Keyframe Locking
                </label>
                <span className="font-mono text-[9px] text-neutral-500">START → END</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative flex h-20 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#DDCAAF]/25 bg-[#0D0D11] transition hover:border-[#1393CB]">
                  {startFrameUrl ? (
                    <>
                      <img src={startFrameUrl} alt="Start" className="h-full w-full object-cover opacity-80" />
                      <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] text-[#1393CB]">
                        START
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setStartFrameUrl(null);
                          setStartFrameName(null);
                        }}
                        className="absolute top-1 right-1 rounded-full bg-black/80 p-1 text-white hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-2 text-center">
                      <Upload className="h-4 w-4 text-[#1393CB]" />
                      <span className="mt-1 text-[10px] font-medium text-neutral-300">Start Frame</span>
                      <span className="text-[9px] text-neutral-500">{startFrameName || "Optional"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleFileRead(e.target.files?.[0], "startFrame")}
                      />
                    </label>
                  )}
                </div>

                <div className="relative flex h-20 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#DDCAAF]/25 bg-[#0D0D11] transition hover:border-[#89F336]">
                  {endFrameUrl ? (
                    <>
                      <img src={endFrameUrl} alt="End" className="h-full w-full object-cover opacity-80" />
                      <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] text-[#89F336]">
                        END
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEndFrameUrl(null);
                          setEndFrameName(null);
                        }}
                        className="absolute top-1 right-1 rounded-full bg-black/80 p-1 text-white hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-2 text-center">
                      <Upload className="h-4 w-4 text-[#89F336]" />
                      <span className="mt-1 text-[10px] font-medium text-neutral-300">End Frame</span>
                      <span className="text-[9px] text-neutral-500">{endFrameName || "Optional"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleFileRead(e.target.files?.[0], "endFrame")}
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Reference Audio Uploader (for A2I / A2V) */}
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

          {/* Text-to-Audio Dedicated Controls: 7 Voice & SFX Personas + Emotion Style */}
          {isPureAudio && (
            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                    Voice, SFX & Score Persona
                  </label>
                  <span className="font-mono text-[9px] text-neutral-500">7 PRESETS</span>
                </div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {VOICE_PERSONAS.map((vp) => (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => setVoicePersona(vp)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        voicePersona.id === vp.id
                          ? "border-[#1393CB] bg-[#1393CB]/15 text-white"
                          : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                      }`}
                    >
                      <span className="font-medium">{vp.label}</span>
                      <span className="font-mono text-[9px] text-[#1393CB]">{vp.tag}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  Emotion & Delivery Tone
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EMOTION_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setEmotionStyle(style)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        emotionStyle === style
                          ? "border-[#1393CB] bg-[#1393CB]/20 text-white"
                          : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Resolution (or Audio Format for T2A) & Batch Count */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            {isPureAudio ? (
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  Audio Master
                </label>
                <div className="flex gap-1">
                  {AUDIO_FORMATS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setAudioFormat(fmt)}
                      className={`font-mono flex-1 rounded-lg border py-1.5 text-[10px] font-bold transition ${
                        audioFormat === fmt
                          ? "border-[#1393CB] bg-[#1393CB] text-black"
                          : "border-[#DDCAAF]/10 bg-[#0D0D11] text-neutral-400 hover:text-white"
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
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
            )}

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                Batch Count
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

          {/* Aspect Ratio: Hidden for Text-to-Audio */}
          {!isPureAudio && (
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
          )}

          {/* Duration Slider */}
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

          {/* Camera Motion Rig Cards */}
          {activeMode.id.includes("v") && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  <Camera className="h-3.5 w-3.5 text-[#89F336]" />
                  Camera Motion
                </label>
                <span className="truncate rounded-full border border-[#89F336]/30 bg-[#89F336]/10 px-2 py-0.5 text-[9px] font-medium text-[#DDCAAF]">
                  {CAMERA_MOTIONS.find((c) => c.id === cameraMotion)?.sub}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {CAMERA_MOTIONS.map((cam) => {
                  const active = cameraMotion === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => setCameraMotion(cam.id)}
                      className={`group relative flex items-center gap-2 overflow-hidden rounded-xl border p-1.5 text-left transition-all duration-300 ${
                        active
                          ? "border-[#89F336]/80 bg-gradient-to-r from-[#1393CB]/15 via-[#0F1016] to-[#89F336]/15 text-white"
                          : "border-[#DDCAAF]/10 bg-[#0B0B0F] text-neutral-400 hover:border-[#DDCAAF]/30 hover:text-white"
                      }`}
                    >
                      <div className="relative h-8 w-10 shrink-0 overflow-hidden rounded-md border border-white/15">
                        <img
                          src={CAMERA_PREVIEW_IMG}
                          alt={cam.label}
                          className={`h-full w-full object-cover transition-transform duration-700 ${cam.anim}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-semibold">{cam.label}</span>
                        <span className="font-mono block text-[9px] text-neutral-500 uppercase">
                          {cam.sub}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Seed Lock & Negative Prompt Drawer */}
          <div className="mt-4 rounded-xl border border-[#DDCAAF]/12 bg-[#0D0D11] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSeedLocked(!seedLocked)}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] font-bold transition ${
                    seedLocked
                      ? "border-[#1393CB] bg-[#1393CB]/15 text-[#1393CB]"
                      : "border-white/10 bg-black/50 text-neutral-400 hover:text-white"
                  }`}
                  title="Lock Seed for reproducible generation"
                >
                  {seedLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  Seed: {seed}
                </button>
                <button
                  type="button"
                  onClick={() => setSeed(Math.floor(100000 + Math.random() * 899999))}
                  className="rounded-md border border-white/10 bg-black/50 p-1 text-neutral-400 hover:text-white"
                  title="Randomize Seed"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedDrawer(!showAdvancedDrawer)}
                className="text-[10px] font-semibold text-[#DDCAAF] hover:text-[#1393CB]"
              >
                {showAdvancedDrawer ? "Hide Negative" : "Negative Prompt"}
              </button>
            </div>

            {showAdvancedDrawer && (
              <div className="mt-2.5 border-t border-white/10 pt-2.5">
                <label className="mb-1 block font-mono text-[9px] text-neutral-400 uppercase">
                  Exclude Artifacts (Negative Prompt)
                </label>
                <input
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/70 px-2.5 py-1.5 text-xs text-neutral-300 focus:border-[#1393CB] focus:outline-none"
                />
              </div>
            )}
          </div>
        </aside>

        {/* 3. CENTER CINEMA STAGE + BOTTOM DIRECTOR PROMPT CONSOLE */}
        <main
          className="relative flex min-w-0 flex-1 flex-col justify-between p-5"
          style={{
            background:
              "radial-gradient(110% 70% at 50% 0%, rgba(19, 147, 203, 0.16) 0%, rgba(109, 44, 21, 0.14) 40%, #030305 100%)",
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.08]"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(19, 147, 203, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(221, 202, 175, 0.35) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          />

          {/* Top Canvas Status Bar */}
          <div className="relative z-10 mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#1393CB]" />
              <span className="font-mono text-xs text-neutral-300">
                {isPureAudio
                  ? `AUDIO STAGE • ${audioFormat} • ${durationSec}S • ${emotionStyle.toUpperCase()} • SEED ${seed}`
                  : `VIEWPORT • ${resolution}${!isImageOnly ? ` • ${durationSec}S` : ""} • ${aspectRatio} • SEED ${seed}`}
              </span>
            </div>

            {savedToVaultToast && (
              <span className="flex items-center gap-1.5 rounded-full border border-[#1393CB]/50 bg-[#1393CB]/20 px-3 py-1 font-mono text-[11px] font-bold text-[#1393CB]">
                <Check className="h-3.5 w-3.5" /> Saved to Vault as {savedToVaultToast}
              </span>
            )}

            {actionToast && (
              <span className="flex items-center gap-1.5 rounded-full border border-[#89F336]/50 bg-[#89F336]/20 px-3 py-1 font-mono text-[11px] font-bold text-[#DDCAAF]">
                <Sparkles className="h-3.5 w-3.5 text-[#89F336]" /> {actionToast}
              </span>
            )}
          </div>

          {/* Center Output Stage */}
<div className="relative z-10 flex w-full min-w-0 max-w-full flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0E]/85 p-3 backdrop-blur-md sm:p-5">
  {isGenerating ? (
    <div className="relative flex w-full min-w-0 max-w-full items-center justify-center overflow-hidden">
      <RadialVortexLoader />
    </div>
  ) : currentResult ? (
              <div className="flex w-full max-w-4xl flex-col items-center">
                <div className="relative w-full overflow-hidden rounded-xl border border-[#DDCAAF]/20 bg-black shadow-2xl">
                  {currentResult.type === "image" && (
                    <img
                      src={currentResult.url}
                      alt={currentResult.prompt}
                      className="max-h-[410px] w-full object-contain"
                    />
                  )}
                  {currentResult.type === "video" && (
                    <video
                      ref={(el) => {
                        mediaRef.current = el;
                      }}
                      src={currentResult.url}
                      controls
                      autoPlay
                      loop
                      onPlay={() => setIsPlayingMedia(true)}
                      onPause={() => setIsPlayingMedia(false)}
                      onTimeUpdate={(e) => setMediaCurrentTime(e.currentTarget.currentTime)}
                      onLoadedMetadata={(e) => setMediaRealDuration(e.currentTarget.duration)}
                      className="max-h-[410px] w-full object-contain"
                    />
                  )}
                  {currentResult.type === "audio" && (
                    <div className="flex flex-col items-center justify-center bg-gradient-to-br from-[#061822] via-[#0B0C10] to-[#220B17] p-12">
                      <AudioLines className="mb-3 h-12 w-12 text-[#1393CB]" />
                      <span className="font-mono mb-4 text-xs text-[#DDCAAF]">
                        {voicePersona.label.toUpperCase()} • {audioFormat}
                      </span>
                      <audio
                        ref={(el) => {
                          mediaRef.current = el;
                        }}
                        src={currentResult.url}
                        controls
                        onPlay={() => setIsPlayingMedia(true)}
                        onPause={() => setIsPlayingMedia(false)}
                        onTimeUpdate={(e) => setMediaCurrentTime(e.currentTarget.currentTime)}
                        onLoadedMetadata={(e) => setMediaRealDuration(e.currentTarget.duration)}
                        className="w-full max-w-md"
                      />
                    </div>
                  )}
                </div>

                {/* Real Playback-Synced Scrubber for Video & Audio */}
                {(currentResult.type === "video" || currentResult.type === "audio") && (
                  <ProAudioWaveform
                    isPlaying={isPlayingMedia}
                    onTogglePlay={handleToggleMediaPlay}
                    progressPercent={progressPercent}
                    onSeek={handleSeekMedia}
                    currentTimeSec={mediaCurrentTime}
                    durationSec={mediaRealDuration || durationSec}
                  />
                )}

                {/* Post-Production Action Pills Bar */}
                <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {currentResult.type === "video" && (
                      <button
                        type="button"
                        onClick={() => {
                          setDurationSec((d) => Math.min(30, d + 5));
                          triggerStageAction("Prototype UI: Duration set +5s for next render");
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-neutral-200 transition hover:border-[#1393CB] hover:text-white"
                      >
                        <FastForward className="h-3.5 w-3.5 text-[#1393CB]" />
                        Extend +5s
                      </button>
                    )}

                    {currentResult.type !== "audio" && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolution("4K");
                          triggerStageAction("Prototype UI: 4K preset selected for next render");
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-neutral-200 transition hover:border-[#1393CB] hover:text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[#1393CB]" />
                        4K Upscale
                      </button>
                    )}

                    {currentResult.type === "image" && (
                      <button
                        type="button"
                        onClick={() => handleAnimateImage(currentResult.url)}
                        className="flex items-center gap-1.5 rounded-lg border border-[#1393CB]/50 bg-[#1393CB]/15 px-3 py-1.5 text-[11px] font-semibold text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
                      >
                        Animate Frame
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSaveOutputToVault(currentResult)}
                      className="flex items-center gap-1.5 rounded-lg border border-[#89F336]/40 bg-[#89F336]/10 px-3 py-1.5 text-[11px] font-semibold text-[#DDCAAF] transition hover:border-[#89F336] hover:bg-[#89F336]/20"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 text-[#89F336]" />
                      Save to Vault (@tag)
                    </button>
                  </div>

                  <a
                    href={currentResult.url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-lg bg-[#DDCAAF] px-4 py-1.5 text-xs font-bold text-black transition hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </div>
              </div>
            ) : (
              <div className="max-w-md text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1393CB]/30 bg-[#1393CB]/10 text-[#1393CB]">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-xl font-bold tracking-wide text-white uppercase">
                  GRUMAN Cinema Stage
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
                  Type your prompt below, tag saved assets with <span className="font-mono text-[#1393CB]">@</span>, or configure your director controls on the left.
                </p>
              </div>
            )}
          </div>

          {/* Bottom Director Prompt Dock */}
          <div className="relative z-30 mt-4 rounded-2xl border border-[#DDCAAF]/20 bg-[#0D0D12]/95 p-3 shadow-[0_15px_50px_rgba(0,0,0,0.85)] backdrop-blur-xl">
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
                placeholder={
                  isPureAudio
                    ? "Describe voiceover dialogue, sound effects, or ambient score..."
                    : `Describe your ${activeMode.label.toLowerCase()} scene, or type @ to insert Vault assets...`
                }
                rows={2}
                className="w-full resize-none bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none sm:text-sm"
              />
            </div>

            {errorMsg && (
              <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400">
                {errorMsg}
              </p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleEnhancePrompt}
                  disabled={isEnhancing}
                  className="flex items-center gap-1.5 rounded-lg border border-[#1393CB]/40 bg-[#1393CB]/15 px-3 py-1.5 text-xs font-semibold text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
                >
                  <Sparkles className={`h-3.5 w-3.5 ${isEnhancing ? "animate-spin" : ""}`} />
                  {isEnhancing ? "Enhancing..." : "AI Enhance"}
                </button>

                <span className="hidden items-center gap-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-mono text-[10px] text-neutral-400 sm:flex">
                  <Layers className="h-3 w-3 text-[#1393CB]" />
                  {isPureAudio
                    ? `${activeMode.label} • ${audioFormat}`
                    : `${activeMode.label} • ${aspectRatio}`}
                </span>
              </div>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="flex items-center gap-2 rounded-xl bg-[#1393CB] px-6 py-2 text-xs font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.45)] transition hover:bg-[#1aa7e5] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Rendering ({renderProgress}%)
                  </>
                ) : (
                  <>
                    <Wand2 className="h-3.5 w-3.5" />
                    Generate ({activeMode.id.includes("v") ? "15 Cr" : activeMode.id.includes("a") ? "3 Cr" : "2 Cr"})
                  </>
                )}
              </button>
            </div>
          </div>
        </main>

        {/* 4. RIGHT RAIL — RENDER QUEUE & SESSION HISTORY */}
        <aside className="w-full shrink-0 border-t border-[#DDCAAF]/12 bg-[#07070A] p-4 xl:h-screen xl:w-[270px] xl:overflow-y-auto xl:border-t-0 xl:border-l">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
            <span className="font-mono text-[11px] font-bold tracking-wider text-[#DDCAAF] uppercase">
              Render Queue
            </span>
            <span className="rounded bg-[#1393CB]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#1393CB]">
              {isGenerating ? "1 ACTIVE" : "IDLE"}
            </span>
          </div>

          {isGenerating ? (
            <div className="mb-4 rounded-xl border border-[#1393CB]/50 bg-[#1393CB]/10 p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="truncate">{activeMode.label}</span>
                <span className="font-mono text-[#1393CB]">{renderProgress}%</span>
              </div>
              <p className="mt-1 truncate text-[10px] text-neutral-300">Prototype Queue Preview</p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/60">
                <div
                  className="h-full rounded-full bg-[#1393CB] transition-all duration-300"
                  style={{ width: `${renderProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="mb-4 rounded-xl border border-white/10 bg-[#0C0C10] p-3 text-center">
              <Clock className="mx-auto h-4 w-4 text-neutral-500" />
              <p className="mt-1 text-[11px] text-neutral-400">No active jobs</p>
            </div>
          )}

          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold tracking-wider text-[#DDCAAF] uppercase">
              Recent Creations
            </span>
            <span className="font-mono text-[10px] text-neutral-500">{history.length}</span>
          </div>

          {history.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-neutral-500">
              Your generated images, videos & audio tracks will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentResult(item)}
                  className={`group overflow-hidden rounded-xl border text-left transition ${
                    currentResult?.id === item.id
                      ? "border-[#1393CB] bg-[#1393CB]/10"
                      : "border-white/10 bg-[#0C0C10] hover:border-[#DDCAAF]/30"
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    {item.type === "audio" ? (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#061822] to-[#220B17]">
                        <AudioLines className="h-6 w-6 text-[#1393CB]" />
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={item.prompt}
                        className="h-full w-full object-cover opacity-85 transition group-hover:scale-105 group-hover:opacity-100"
                      />
                    )}
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#1393CB]">
                      {item.modeId.toUpperCase()}
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="truncate text-[11px] font-medium text-white">{item.prompt}</p>
                    <p className="font-mono mt-0.5 text-[9px] text-neutral-500">{item.specs}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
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