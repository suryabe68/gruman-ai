"use client";

import React from "react";
import { Play, Pause, Volume2 } from "lucide-react";

interface ProAudioWaveformProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  progressPercent: number;
  onSeek: (percent: number) => void;
  currentTimeSec: number;
  durationSec: number;
}

const ACOUSTIC_PEAKS = [
  12, 18, 28, 45, 76, 92, 68, 40, 24, 35, 62, 88, 96, 74, 52, 30, 18, 14,
  26, 54, 82, 95, 86, 60, 38, 22, 44, 70, 84, 65, 42, 20, 12, 16, 36, 68,
  94, 100, 88, 72, 48, 28, 19, 32, 58, 79, 91, 76, 50, 34, 22, 15, 29, 64,
  89, 97, 81, 56, 33, 21, 41, 73, 90, 84, 62, 39, 25, 16, 14, 27, 55, 85,
  96, 78, 53, 31, 19, 37, 67, 93, 87, 64, 43, 26, 17, 30, 61, 86, 75, 49,
  29, 18, 24, 52, 80, 92, 71, 46, 27, 16, 13, 22, 44, 63, 48, 28, 17, 11,
];

export default function ProAudioWaveform({
  isPlaying,
  onTogglePlay,
  progressPercent,
  onSeek,
  currentTimeSec,
  durationSec,
}: ProAudioWaveformProps) {
  const formatTime = (s: number) => {
    const safe = Number.isFinite(s) && s >= 0 ? Math.floor(s) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins < 10 ? `0${mins}` : mins}:${secs < 10 ? `0${secs}` : secs}`;
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    onSeek(Math.max(0, Math.min(100, pct)));
  };

  return (
    <div className="mt-3 w-full rounded-xl border border-white/10 bg-[#07080C]/90 px-3.5 py-2.5 shadow-inner">
      <div className="flex items-center gap-3">
        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={onTogglePlay}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1393CB] to-[#B8FF2C] text-black shadow-[0_0_15px_rgba(184,255,44,0.28)] transition hover:opacity-90"
          title={isPlaying ? "Pause Playback" : "Play Playback"}
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
        </button>

        {/* Synced Media Timecode */}
        <div className="font-mono flex shrink-0 items-center gap-1 text-[10px]">
          <span className="font-bold text-[#B8FF2C]">{formatTime(currentTimeSec)}</span>
          <span className="text-neutral-600">/</span>
          <span className="text-neutral-400">{formatTime(durationSec)}</span>
        </div>

        {/* Interactive Visual Scrubber */}
        <div
          onClick={handleTrackClick}
          title="Click anywhere to seek playback"
          className="group relative flex h-11 flex-1 cursor-pointer flex-col justify-center overflow-hidden px-1 select-none"
        >
          <div className="flex h-[22px] w-full items-end gap-[1.5px]">
            {ACOUSTIC_PEAKS.map((peak, idx) => {
              const pos = (idx / ACOUSTIC_PEAKS.length) * 100;
              const isPlayed = pos <= progressPercent;
              return (
                <div
                  key={`top-${idx}`}
                  className={`flex-1 rounded-t-[1px] transition-colors duration-150 ${
                    isPlayed
                      ? "bg-gradient-to-t from-[#1393CB] to-[#B8FF2C]"
                      : "bg-white/20 group-hover:bg-white/30"
                  }`}
                  style={{ height: `${peak}%` }}
                />
              );
            })}
          </div>

          <div className="h-[1px] w-full bg-white/10" />

          <div className="flex h-[15px] w-full items-start gap-[1.5px] opacity-55">
            {ACOUSTIC_PEAKS.map((peak, idx) => {
              const pos = (idx / ACOUSTIC_PEAKS.length) * 100;
              const isPlayed = pos <= progressPercent;
              return (
                <div
                  key={`bot-${idx}`}
                  className={`flex-1 rounded-b-[1px] transition-colors duration-150 ${
                    isPlayed ? "bg-[#1393CB]" : "bg-white/15"
                  }`}
                  style={{ height: `${Math.max(12, peak * 0.85)}%` }}
                />
              );
            })}
          </div>

          {/* Laser Playhead Needle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#B8FF2C] shadow-[0_0_8px_#B8FF2C]"
            style={{ left: `${progressPercent}%` }}
          />
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-black/50 px-2 py-1 sm:flex">
          <Volume2 className="h-3.5 w-3.5 text-[#B8FF2C]" />
          <span className="font-mono text-[9px] text-neutral-400">SCRUBBER</span>
        </div>
      </div>
    </div>
  );
}