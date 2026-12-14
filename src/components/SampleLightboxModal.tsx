"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Sparkles, Copy, Check, Heart, Camera, Maximize2 } from "lucide-react";
import { VideoSampleItem } from "@/data/videoSamples";

interface SampleLightboxModalProps {
  sample: VideoSampleItem | null;
  onClose: () => void;
}

export default function SampleLightboxModal({
  sample,
  onClose,
}: SampleLightboxModalProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  if (!sample) return null;

  const inferredRatio = sample.aspectClass.includes("9/16")
    ? "9:16"
    : sample.aspectClass.includes("square")
    ? "1:1"
    : "16:9";

  const inferredCamera =
    sample.tag === "Drone Rig"
      ? "FPV Drone"
      : sample.tag === "Dolly In"
      ? "Zoom In"
      : "Auto";

  const handleCopyPrompt = () => {
    navigator.clipboard?.writeText(sample.prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleRemixInStudio = () => {
    const params = new URLSearchParams({
      mode: "t2v",
      prompt: sample.prompt,
      ratio: inferredRatio,
      res: "1080p",
      camera: inferredCamera,
    });
    onClose();
    router.push(`/studio?${params.toString()}`);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-xl"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#DDCAAF]/20 bg-[#0A0A0E]/95 shadow-[0_30px_90px_rgba(0,0,0,0.95)] lg:flex-row"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/70 text-neutral-300 backdrop-blur-md transition hover:border-[#1393CB] hover:text-white"
          title="Close preview"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left Video Player */}
        <div className="flex flex-1 items-center justify-center bg-black p-4">
          <video
            src={sample.videoUrl}
            poster={sample.posterUrl}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-[70vh] w-full rounded-2xl object-contain"
          />
        </div>

        {/* Right Metadata & Remix Panel */}
        <div className="flex w-full shrink-0 flex-col justify-between border-t border-[#DDCAAF]/12 bg-[#0D0D12] p-6 lg:w-[340px] lg:border-t-0 lg:border-l">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-[#1393CB]/40 bg-[#1393CB]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#1393CB]">
                {sample.tag}
              </span>
              <span className="flex items-center gap-1 text-xs text-neutral-400">
                <Heart className="h-3.5 w-3.5 text-[#FF36A6]" />
                {sample.likes}
              </span>
            </div>

            <h2 className="mt-3 text-lg font-bold text-white">{sample.title}</h2>
            <p className="font-mono text-xs text-[#DDCAAF]/80">{sample.creator}</p>

            {/* Technical Spec Chips */}
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-2.5 py-1 font-mono text-[11px] text-neutral-300">
                <Maximize2 className="h-3 w-3 text-[#1393CB]" />
                {inferredRatio}
              </span>
              <span className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-2.5 py-1 font-mono text-[11px] text-neutral-300">
                <Camera className="h-3 w-3 text-[#FF36A6]" />
                {inferredCamera}
              </span>
            </div>

            {/* Prompt Box */}
            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[#DDCAAF] uppercase">
                  Director Prompt
                </span>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#1393CB] hover:underline"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <p className="rounded-xl border border-white/10 bg-black/60 p-3 text-xs leading-relaxed text-neutral-300">
                {sample.prompt}
              </p>
            </div>
          </div>

          {/* Primary Remix CTA */}
          <button
            type="button"
            onClick={handleRemixInStudio}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1393CB] py-3 text-xs font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.45)] transition hover:bg-[#1aa7e5]"
          >
            <Sparkles className="h-4 w-4" />
            Remix in Studio
          </button>
        </div>
      </div>
    </div>
  );
}