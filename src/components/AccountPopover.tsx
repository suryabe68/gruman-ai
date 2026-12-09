"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { LogOut, Zap, FolderOpen, User, Sparkles } from "lucide-react";

interface AccountPopoverProps {
  onOpenCredits: () => void;
}

export default function AccountPopover({ onOpenCredits }: AccountPopoverProps) {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) {
    return (
      <Link
        href="/auth"
        className="flex w-13 flex-col items-center justify-center rounded-xl border border-[#DDCAAF]/20 bg-[#0D0D10] py-2 text-[10px] font-semibold text-[#DDCAAF] transition hover:border-[#1393CB] hover:text-white"
      >
        <User className="mb-0.5 h-3.5 w-3.5 text-[#1393CB]" />
        Sign In
      </Link>
    );
  }

  const handleLogout = () => {
    setOpen(false);
    signOut();
    router.push("/");
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-13 flex-col items-center justify-center rounded-xl border border-[#1393CB]/50 bg-[#1393CB]/15 py-2 text-[10px] font-bold text-white transition hover:border-[#1393CB]"
      >
        <span className="mb-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1393CB] text-[10px] font-extrabold text-black">
          {user.name[0]}
        </span>
        <span className="max-w-[46px] truncate">{user.name}</span>
      </button>

      {open && (
        <div className="absolute bottom-0 left-16 z-50 w-64 rounded-2xl border border-[#DDCAAF]/20 bg-[#0A0A0F]/95 p-4 shadow-[0_25px_70px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          <div className="flex items-center gap-3 border-b border-[#DDCAAF]/10 pb-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1393CB] text-sm font-extrabold text-black">
              {user.name[0]}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">{user.name}</p>
              <p className="truncate text-[11px] text-neutral-400">{user.email}</p>
            </div>
          </div>

          <div className="my-3 rounded-xl border border-[#DDCAAF]/10 bg-[#111118] p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-neutral-400">Studio Balance</span>
              <span className="font-mono font-bold text-[#1393CB]">
                {user.credits || 0} Credits
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className="text-neutral-400">Free Image Sample</span>
              <span className="font-mono font-semibold text-[#DDCAAF]">
                {user.freeImageSampleLeft} Left
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenCredits();
              }}
              className="flex w-full items-center gap-2 rounded-xl bg-[#1393CB]/15 px-3 py-2 text-xs font-semibold text-[#1393CB] transition hover:bg-[#1393CB] hover:text-black"
            >
              <Zap className="h-3.5 w-3.5" />
              Top Up Credits
            </button>

            <Link
              href="/assets"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-neutral-300 transition hover:bg-white/5 hover:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#DDCAAF]" />
              Manage @Assets
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-red-400 transition hover:bg-red-500/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}