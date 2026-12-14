"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  loadVaultAssets,
  saveVaultAssets,
  AssetItem,
  MediaType,
  INITIAL_ASSETS,
} from "@/lib/assetsStore";
import {
  Home,
  Sparkles,
  LayoutGrid,
  FolderOpen,
  Upload,
  Search,
  Star,
  Check,
  ArrowRight,
  Play,
  AudioLines,
  Image as ImageIcon,
  Video,
  Trash2,
  Code2,
  User,
  AtSign,
  AlertTriangle,
  X,
} from "lucide-react";

type AssetCategory = "all" | "references" | "favorites" | "starter";
type SortOption = "newest" | "az" | "favorites";

const MAX_PROTOTYPE_BYTES = 3.5 * 1024 * 1024; // 3.5 MB browser localStorage guard

export default function GrumanAssetsPage() {
  const [assets, setAssets] = useState<AssetItem[]>(INITIAL_ASSETS);
  const [activeTab, setActiveTab] = useState<AssetCategory>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | MediaType>("all");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    setAssets(loadVaultAssets());
  }, []);

  const updateAssets = (updater: (prev: AssetItem[]) => AssetItem[]): boolean => {
    try {
      const next = updater(assets);
      saveVaultAssets(next);
      setAssets(next);
      return true;
    } catch {
      setUploadError(
        "Browser local storage quota exceeded. Delete unused items before uploading larger files."
      );
      return false;
    }
  };

  const handleToggleStar = (id: string) => {
    updateAssets((prev) =>
      prev.map((item) => (item.id === id ? { ...item, starred: !item.starred } : item))
    );
  };

  const handleDelete = (id: string) => {
    setUploadError(null);
    updateAssets((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCopyHandle = (id: string, handle: string) => {
    navigator.clipboard?.writeText(handle);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleUploadReference = (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);

    const isImage = file.type.startsWith("image/");
    const isAudio = file.type.startsWith("audio/");

    if (!isImage && !isAudio) {
      setUploadError("Unsupported file format. Please upload a PNG, JPG, WEBP, MP3, or WAV file.");
      return;
    }

    if (file.size > MAX_PROTOTYPE_BYTES) {
      setUploadError(
        `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(
          1
        )} MB. Prototype local vault limit is 3.5 MB.`
      );
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setUploadError("Failed to read the selected file. Please try again.");
    };
    reader.onload = () => {
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      const handleSlug = `@${cleanName.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 14)}`;
      const newAsset: AssetItem = {
        id: Date.now().toString(),
        title: cleanName,
        handle: handleSlug,
        type: isAudio ? "audio" : "image",
        modeTag: isAudio ? "REF • AUDIO" : "REF • FRAME",
        category: "references",
        starred: false,
        url: reader.result as string,
        prompt: `Uploaded ${isAudio ? "audio track" : "reference frame"}: ${file.name}`,
        date: "Just now",
      };
      const saved = updateAssets((prev) => [newAsset, ...prev]);
      if (saved) setActiveTab("references");
    };
    reader.readAsDataURL(file);
  };

  const filteredAssets = assets
    .filter((item) => {
      const matchesTab =
        activeTab === "all"
          ? true
          : activeTab === "favorites"
          ? item.starred
          : activeTab === "references"
          ? item.category === "references"
          : item.category === "starter";

      const matchesType = typeFilter === "all" ? true : item.type === typeFilter;
      const matchesSearch =
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.handle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.prompt.toLowerCase().includes(searchQuery.toLowerCase());

      return matchesTab && matchesType && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === "az") return a.title.localeCompare(b.title);
      if (sortBy === "favorites") return Number(b.starred) - Number(a.starred);
      return 0;
    });

  return (
    <div className="flex min-h-screen w-full bg-[#000000] text-white selection:bg-[#1393CB] selection:text-black">
      {/* LEFT FIXED SLIM ICON SIDEBAR */}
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

            <Link
              href="/studio"
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <Sparkles className="h-4 w-4" />
              <span>Generate</span>
            </Link>

            <Link
              href="/studio?mode=t2i"
              className="flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-neutral-400 transition hover:bg-white/5 hover:text-[#DDCAAF]"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Canvas</span>
            </Link>

            <div className="flex w-14 flex-col items-center gap-1 rounded-xl bg-[#1393CB]/15 py-2 text-[10px] font-medium text-[#1393CB]">
              <FolderOpen className="h-4 w-4" />
              <span>Assets</span>
            </div>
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

          <div className="flex w-13 flex-col items-center justify-center rounded-xl border border-[#DDCAAF]/20 bg-[#0D0D10] py-2 text-[10px] font-semibold text-[#DDCAAF]">
            <User className="mb-0.5 h-3.5 w-3.5 text-[#1393CB]" />
            Vault
          </div>
        </div>
      </aside>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-around border-t border-[#DDCAAF]/15 bg-[#050507]/95 py-2 backdrop-blur-xl sm:hidden">
        <Link href="/workspace" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <Home className="h-4 w-4" />
          <span>Home</span>
        </Link>
        <Link href="/studio" className="flex flex-col items-center gap-0.5 text-[10px] text-neutral-400">
          <Sparkles className="h-4 w-4" />
          <span>Studio</span>
        </Link>
        <Link href="/assets" className="flex flex-col items-center gap-0.5 text-[10px] font-semibold text-[#1393CB]">
          <FolderOpen className="h-4 w-4" />
          <span>Assets</span>
        </Link>
      </nav>

      {/* MAIN ASSETS WORKSPACE */}
      <div
        className="relative flex min-w-0 flex-1 flex-col overflow-x-hidden px-6 py-8 pb-20 sm:pb-8"
        style={{
          background:
            "radial-gradient(120% 65% at 50% -10%, rgba(19, 147, 203, 0.22) 0%, rgba(109, 44, 21, 0.18) 40%, #030305 100%)",
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(19, 147, 203, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(221, 202, 175, 0.35) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
            maskImage: "radial-gradient(ellipse 90% 60% at 50% 10%, #000 35%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 90% 60% at 50% 10%, #000 35%, transparent 100%)",
          }}
        />

        {/* Top Header */}
        <header className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#DDCAAF]/12 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-3xl font-bold tracking-wider text-white uppercase">
                GRUMAN <span className="text-[#1393CB]">ASSETS</span>
              </h1>
              <span className="font-mono rounded-md border border-[#6D2C15] bg-[#6D2C15]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#DDCAAF]">
                {assets.length} ITEMS
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-400">
              Manage your generated renders, reusable @reference subjects, and audio tracks in one vault.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#1393CB] px-5 py-2.5 text-xs font-bold text-black shadow-[0_0_25px_rgba(19,147,203,0.35)] transition hover:bg-[#1aa7e5]">
            <Upload className="h-4 w-4" />
            Upload @Reference (Max 3.5MB)
            <input
              type="file"
              accept="image/*,audio/*"
              className="hidden"
              onChange={(e) => handleUploadReference(e.target.files?.[0])}
            />
          </label>
        </header>

        {/* Validation / Storage Error Banner */}
        {uploadError && (
          <div className="relative z-10 mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-3 text-xs text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{uploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="text-red-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Tabs + Media Type Filter + Sort + Search Toolbar */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0E] p-1">
            {[
              { id: "all", label: "All Creations" },
              { id: "references", label: "References (@)" },
              { id: "favorites", label: "Favorites" },
              { id: "starter", label: "Starter Kit" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as AssetCategory)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-[#1393CB] text-black"
                    : "text-neutral-400 hover:text-[#DDCAAF]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-xl border border-[#DDCAAF]/12 bg-[#0A0A0E] p-1">
              {[
                { id: "all", label: "All" },
                { id: "video", label: "Video", icon: Video },
                { id: "image", label: "Image", icon: ImageIcon },
                { id: "audio", label: "Audio", icon: AudioLines },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTypeFilter(f.id as "all" | MediaType)}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      typeFilter === f.id
                        ? "bg-[#DDCAAF] font-bold text-black"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    {Icon && <Icon className="h-3 w-3" />}
                    {f.label}
                  </button>
                );
              })}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort assets"
              className="rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0E] px-3 py-2 text-xs text-neutral-300 focus:border-[#1393CB] focus:outline-none"
            >
              <option value="newest">Sort: Newest</option>
              <option value="az">Sort: A – Z</option>
              <option value="favorites">Sort: Favorites</option>
            </select>

            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or @handle..."
                className="w-48 rounded-xl border border-[#DDCAAF]/15 bg-[#0A0A0E] py-2 pr-8 pl-3 text-xs text-white placeholder-neutral-500 focus:border-[#1393CB] focus:outline-none sm:w-56"
              />
              <Search className="pointer-events-none absolute top-2.5 right-2.5 h-3.5 w-3.5 text-neutral-500" />
            </div>
          </div>
        </div>

        {/* 4-Column Assets Grid */}
        <div className="relative z-10 mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredAssets.map((item) => (
            <div
              key={item.id}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0E] transition-all hover:border-[#1393CB]/60"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                {item.type === "audio" ? (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#061822] via-[#0B0C10] to-[#261109] p-4">
                    <AudioLines className="h-9 w-9 text-[#1393CB]" />
                    <span className="font-mono mt-2 text-[10px] text-[#DDCAAF]">
                      AUDIO REFERENCE TRACK
                    </span>
                  </div>
                ) : (
                  <img
                    src={item.url}
                    alt={item.title}
                    className="h-full w-full object-cover opacity-85 transition duration-500 group-hover:scale-105 group-hover:opacity-100"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0E] via-transparent to-black/40" />

                <div className="absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between">
                  <span className="font-mono rounded-md border border-[#DDCAAF]/20 bg-black/75 px-2 py-0.5 text-[9px] font-bold text-[#DDCAAF] backdrop-blur-md">
                    {item.modeTag}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleToggleStar(item.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-neutral-300 backdrop-blur-md transition hover:text-[#DDCAAF]"
                    title="Favorite"
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${
                        item.starred ? "fill-[#DDCAAF] text-[#DDCAAF]" : ""
                      }`}
                    />
                  </button>
                </div>

                {item.type === "video" && (
                  <div className="absolute bottom-2.5 left-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#1393CB] text-black shadow-lg">
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-white">{item.title}</h3>
                    <button
                      type="button"
                      onClick={() => handleCopyHandle(item.id, item.handle)}
                      className="font-mono flex shrink-0 items-center gap-1 rounded border border-[#1393CB]/30 bg-[#1393CB]/10 px-1.5 py-0.5 text-[10px] text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
                      title="Copy @mention tag"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-2.5 w-2.5" /> Copied
                        </>
                      ) : (
                        <>
                          <AtSign className="h-2.5 w-2.5" />
                          {item.handle.replace("@", "")}
                        </>
                      )}
                    </button>
                  </div>

                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-neutral-400">
                    {item.prompt}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#DDCAAF]/10 pt-3">
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg p-1.5 text-neutral-500 transition hover:bg-red-500/10 hover:text-red-400"
                    title="Remove asset"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>

                  <Link
                    href={`/studio?mode=${
                      item.type === "image" ? "i2v" : item.type === "audio" ? "t2a" : "t2v"
                    }&prompt=${encodeURIComponent(`${item.handle} ${item.prompt}`)}`}
                    className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#FF36A6] to-[#1393CB] px-3 py-1.5 text-[11px] font-bold text-black transition hover:opacity-90"
                  >
                    Use {item.handle}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>

        {filteredAssets.length === 0 && (
          <div className="relative z-10 mt-12 flex flex-col items-center justify-center rounded-2xl border border-[#DDCAAF]/15 bg-[#0A0A0E]/80 py-16 text-center">
            <FolderOpen className="h-10 w-10 text-[#1393CB]" />
            <h3 className="mt-3 text-base font-bold text-white">No assets found</h3>
            <p className="mt-1 max-w-xs text-xs text-neutral-400">
              Try clearing your filter or upload a new image/audio reference to build your @mention library.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}