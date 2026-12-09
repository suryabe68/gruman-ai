"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

interface UserProfile {
  name: string;
  email: string;
  freeImageSampleLeft: number;
  credits: number;
  isProMember: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  signInWithGoogle: () => void;
  signInWithEmail: (email: string) => void;
  signOut: () => void;
  consumeFreeSample: () => void;
  addCredits: (amount: number) => void;
  deductCredits: (amount: number) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const STORAGE_KEY = "gruman_ai_user_v1";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setUser({ credits: 0, ...parsed });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistUser = (profile: UserProfile | null) => {
    setUser(profile);
    try {
      if (profile) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const signInWithGoogle = () => {
    persistUser({
      name: "Creator Studio",
      email: "creator@gruman.ai",
      freeImageSampleLeft: 1,
      credits: 0,
      isProMember: false,
    });
  };

  const signInWithEmail = (email: string) => {
    const displayName = email.split("@")[0] || "Creator";
    persistUser({
      name: displayName.charAt(0).toUpperCase() + displayName.slice(1),
      email,
      freeImageSampleLeft: 1,
      credits: 0,
      isProMember: false,
    });
  };

  const signOut = () => {
    persistUser(null);
  };

  const consumeFreeSample = () => {
    if (!user) return;
    persistUser({
      ...user,
      freeImageSampleLeft: Math.max(0, user.freeImageSampleLeft - 1),
    });
  };

  const addCredits = (amount: number) => {
    if (!user) return;
    persistUser({
      ...user,
      credits: (user.credits || 0) + amount,
      isProMember: true,
    });
  };

  const deductCredits = (amount: number): boolean => {
    if (!user || (user.credits || 0) < amount) return false;
    persistUser({
      ...user,
      credits: user.credits - amount,
    });
    return true;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        signInWithGoogle,
        signInWithEmail,
        signOut,
        consumeFreeSample,
        addCredits,
        deductCredits,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}