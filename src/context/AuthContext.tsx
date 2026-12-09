"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

interface UserProfile {
  name: string;
  email: string;
  freeImageSampleLeft: number;
  isProMember: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  signInWithGoogle: () => void;
  signInWithEmail: (email: string) => void;
  signOut: () => void;
  consumeFreeSample: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STORAGE_KEY = "gruman_ai_user_v1";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setUser(JSON.parse(saved));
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
      isProMember: false,
    });
  };

  const signInWithEmail = (email: string) => {
    const displayName = email.split("@")[0] || "Creator";
    persistUser({
      name: displayName.charAt(0).toUpperCase() + displayName.slice(1),
      email,
      freeImageSampleLeft: 1,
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

  return (
    <AuthContext.Provider
      value={{ user, signInWithGoogle, signInWithEmail, signOut, consumeFreeSample }}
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