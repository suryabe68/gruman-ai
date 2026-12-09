"use client";

import React from "react";
import { Image as ImageIcon, UserCheck, AudioLines, Sparkles } from "lucide-react";

export interface ReferenceAssetItem {
  tag: string;
  label: string;
  category: "Image" | "Character" | "Audio";
  preview?: string;
}

export const DEFAULT_VAULT_REFERENCES: ReferenceAssetItem[] = [
  {
    tag: "@solaris_hero",
    label: "Solaris Desert Wanderer",
    category: "Character",
    preview: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?q=80&w=120&auto=format&fit=crop",
  },
  {
    tag: "@aria_subject",
    label: "Aria Cyberpunk Portrait",
    category: "Character",
    preview: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=120&auto=format&fit=crop",
  },
  {
    tag: "@cyber_tokyo",
    label: "Midnight Rain Neon Street",
    category: "Image",
    preview: "https://images.unsplash.com/photo-1542051841857-5f90071e7989?q=80&w=120&auto=format&fit=crop",
  },
  {
    tag: "@sub_bass_sfx",
    label: "Anamorphic Low-End Pulse",
    category: "Audio",
  },
];

interface PromptReferenceDropdownProps {
  query: string;
  onSelect: (tag: string) => void;
}

export default function PromptReferenceDropdown({
  query,
  onSelect,
}: PromptReferenceDropdownProps) {
  const cleanQuery = query.replace(/^@/, "").toLowerCase();
  const filtered = DEFAULT_VAULT_REFERENCES.filter(
    (item) =>
      item.tag.toLowerCase().includes(cleanQuery) ||
      item.label.toLowerCase().includes(cleanQuery)
  );

  if (filtered.length === 0) return null;

  return (
    <div className="absolute bottom-full left-0 z-50 mb-2 w-72 overflow-hidden rounded-2xl border border-[#1393CB]/40 bg-[#0A0A0F]/95 p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.95)] backdrop-blur-xl">
      <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold tracking-wider text-[#DDCAAF]/75 uppercase">
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-[#1393CB]" />
          Vault @References
        </span>
        <span className="font-mono text-[9px] text-neutral-500">Click to insert</span>
      </div>

      <div className="mt-0.5 space-y-1">
        {filtered.map((item) => (
          <button
            key={item.tag}
            type="button"
            onClick={() => onSelect(item.tag)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[#1393CB]/15"
          >
            {item.preview ? (
              <img
                src={item.preview}
                alt={item.label}
                className="h-8 w-8 shrink-0 rounded-lg border border-[#DDCAAF]/20 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#1393CB]/30 bg-[#1393CB]/10 text-[#1393CB]">
                <AudioLines className="h-4 w-4" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="font-mono truncate text-xs font-bold text-[#1393CB]">
                {item.tag}
              </p>
              <p className="truncate text-[11px] text-neutral-400">{item.label}</p>
            </div>

            <span className="rounded border border-[#DDCAAF]/15 bg-black/60 px-1.5 py-0.5 text-[9px] text-[#DDCAAF]">
              {item.category === "Character" ? (
                <UserCheck className="inline h-2.5 w-2.5" />
              ) : item.category === "Image" ? (
                <ImageIcon className="inline h-2.5 w-2.5" />
              ) : (
                <AudioLines className="inline h-2.5 w-2.5" />
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}