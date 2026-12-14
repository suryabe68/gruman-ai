"use client";

import React, {
  createContext,
  useContext,
  useSyncExternalStore,
} from "react";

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
const AUTH_EVENT = "gruman-auth-updated";

let cachedRaw: string | null | undefined;
let cachedUser: UserProfile | null = null;

function subscribeAuth(onStoreChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(AUTH_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(AUTH_EVENT, onStoreChange);
  };
}

function getAuthSnapshot(): UserProfile | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedUser = null;

      if (raw) {
        const parsed = JSON.parse(raw);

        if (
          parsed &&
          typeof parsed === "object" &&
          typeof parsed.email === "string"
        ) {
          cachedUser = {
            credits: 0,
            ...parsed,
          };
        }
      }
    }

    return cachedUser;
  } catch {
    return null;
  }
}

function getAuthServerSnapshot(): UserProfile | null {
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
const user = useSyncExternalStore(
  subscribeAuth,
  getAuthSnapshot,
  getAuthServerSnapshot
);

const persistUser = (profile: UserProfile | null) => {
  try {
    if (profile) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(profile)
      );
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }

    window.dispatchEvent(new Event(AUTH_EVENT));
  } catch (error) {
    console.error("Unable to persist demo session.", error);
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