"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Sparkles, Heart, Maximize2 } from "lucide-react";
import { VideoSampleItem } from "@/data/videoSamples";

interface SampleVideoCardProps {
  item: VideoSampleItem;
  onPreview?: (item: VideoSampleItem) => void;
}

export default function SampleVideoCard({ item, onPreview }: SampleVideoCardProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseEnter = () => {
    setIsHovered(true);
    videoRef.current?.play().catch(() => {});
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  };

  const handleRecreate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const ratio = item.aspectClass.includes("9/16")
      ? "9:16"
      : item.aspectClass.includes("square")
      ? "1:1"
      : "16:9";
    router.push(
      `/studio?mode=t2v&ratio=${encodeURIComponent(ratio)}&prompt=${encodeURIComponent(
        item.prompt
      )}`
    );
  };

  const handleOpenLightbox = () => {
    if (onPreview) {
      onPreview(item);
    } else {
      router.push(`/studio?mode=t2v&prompt=${encodeURIComponent(item.prompt)}`);
    }
  };

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleOpenLightbox}
      className={`group relative mb-3 break-inside-avoid cursor-pointer overflow-hidden rounded-2xl border border-[#DDCAAF]/15 bg-[#0B0B10] transition hover:border-[#1393CB]/60 ${item.aspectClass}`}
    >
      <video
        ref={videoRef}
        src={item.videoUrl}
        poster={item.posterUrl}
        muted
        loop
        playsInline
        preload="metadata"
        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
      />

      {/* Top Left Tag + Preview Hint */}
      <div className="absolute top-3 right-3 left-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-md">
          <Play
            className={`h-3 w-3 ${
              isHovered ? "fill-[#1393CB] text-[#1393CB]" : "text-white"
            }`}
          />
          <span>{item.tag}</span>
        </div>

        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/80 opacity-0 backdrop-blur-md transition group-hover:opacity-100">
          <Maximize2 className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Bottom Gradient + Hover Recreate CTA */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-black/95 via-black/55 to-transparent p-3.5">
        {isHovered && (
          <button
            type="button"
            onClick={handleRecreate}
            className="mb-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1393CB] py-2 text-xs font-bold text-black shadow-[0_0_20px_rgba(19,147,203,0.45)] transition hover:bg-[#1aa7e5]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Remix in Studio
          </button>
        )}

        <div className="flex items-center justify-between text-[11px] text-neutral-300">
          <span className="truncate font-medium text-white/90">{item.creator}</span>
          <span className="flex items-center gap-1 text-neutral-400">
            <Heart className="h-3 w-3 text-[#FF36A6]" />
            {item.likes}
          </span>
        </div>
      </div>
    </div>
  );
}