"use client";

import React, { useState, useEffect } from "react";
import { Image as ImageIcon, UserCheck, AudioLines, Sparkles } from "lucide-react";
import { loadVaultAssets, AssetItem } from "@/lib/assetsStore";

export interface ReferenceAssetItem {
  tag: string;
  label: string;
  category: "Image" | "Character" | "Audio";
  preview?: string;
}

interface PromptReferenceDropdownProps {
  query: string;
  onSelect: (tag: string) => void;
}

export default function PromptReferenceDropdown({
  query,
  onSelect,
}: PromptReferenceDropdownProps) {
  const [vaultItems, setVaultItems] = useState<ReferenceAssetItem[]>([]);

  useEffect(() => {
    const assets: AssetItem[] = loadVaultAssets();
    const mapped: ReferenceAssetItem[] = assets.map((a) => ({
      tag: a.handle,
      label: a.title,
      category:
        a.type === "audio"
          ? "Audio"
          : a.category === "references"
          ? "Character"
          : "Image",
      preview: a.type !== "audio" ? a.url : undefined,
    }));
    setVaultItems(mapped);
  }, []);

  const cleanQuery = query.replace(/^@/, "").toLowerCase();
  const filtered = vaultItems.filter(
    (item) =>
      item.tag.toLowerCase().includes(cleanQuery) ||
      item.label.toLowerCase().includes(cleanQuery)
  );

  if (filtered.length === 0) return null;

  return (
    <div
      className="absolute top-0 left-7 z-[60] w-80 overflow-hidden rounded-2xl border border-white/20 bg-white/[0.06] p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.18)] backdrop-blur-2xl"
      style={{
        backgroundImage:
          "linear-gradient(135deg, rgba(19, 147, 203, 0.14) 0%, rgba(12, 14, 22, 0.58) 50%, rgba(255, 54, 166, 0.12) 100%)",
      }}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5 text-[10px] font-semibold tracking-wider text-[#DDCAAF]/85 uppercase">
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-[#1393CB]" />
          Vault @References
        </span>
        <span className="font-mono text-[9px] text-white/50">Click to insert</span>
      </div>

      <div className="mt-1 max-h-56 space-y-1 overflow-y-auto pr-0.5">
        {filtered.map((item) => (
          <button
            key={item.tag}
            type="button"
            onClick={() => onSelect(item.tag)}
            className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition hover:border-[#1393CB]/35 hover:bg-white/[0.09] hover:backdrop-blur-md"
          >
            {item.preview ? (
              <img
                src={item.preview}
                alt={item.label}
                className="h-8 w-8 shrink-0 rounded-lg border border-white/20 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#1393CB]/40 bg-[#1393CB]/15 text-[#1393CB]">
                <AudioLines className="h-4 w-4" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="font-mono truncate text-xs font-bold text-[#1393CB] drop-shadow-[0_0_8px_rgba(19,147,203,0.4)]">
                {item.tag}
              </p>
              <p className="truncate text-[11px] text-white/75">{item.label}</p>
            </div>

            <span className="rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-[#DDCAAF]">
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