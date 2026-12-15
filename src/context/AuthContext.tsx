
"use client";

import React, {
  createContext,
  useContext,
  useSyncExternalStore,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";

import {
  getServerSession,
  loginWithEmail,
  logoutServerSession,
  startGoogleSignIn,
  type ServerSession,
} from "@/lib/auth/auth-client";

const DEMO_AUTH =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_AUTH_MODE === "demo";

interface UserProfile {
  name: string;
  email: string;
  freeImageSampleLeft: number;
  credits: number;
  isProMember: boolean;
}

interface AuthContextType {
  isDemoMode: boolean;
  serverSession: ServerSession | null;
  authLoading: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<void>;
  googleLogin: (redirectPath: string) => Promise<void>;
  refreshIdentity: () => Promise<void>;
  user: UserProfile | null;
  signInWithGoogle: () => void;
  signInWithEmail: (email: string) => void;
  signOut: () => void;
  consumeFreeSample: () => void;
  addCredits: (amount: number) => void;
  deductCredits: (amount: number) => boolean;
}

type AuthOperation =
  | "refresh"
  | "login"
  | "logout"
  | "google";

const AuthContext =
  createContext<AuthContextType | undefined>(undefined);

const STORAGE_KEY = "gruman_ai_user_v1";
const AUTH_EVENT = "gruman-auth-updated";

let cachedRaw: string | null | undefined;
let cachedUser: UserProfile | null = null;

function subscribeAuth(
  onStoreChange: () => void,
): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === STORAGE_KEY ||
      event.key === null
    ) {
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
  if (!DEMO_AUTH || typeof window === "undefined") {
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
          typeof parsed.name === "string" &&
          typeof parsed.email === "string" &&
          Number.isSafeInteger(parsed.credits) &&
          parsed.credits >= 0 &&
          Number.isSafeInteger(parsed.freeImageSampleLeft) &&
          parsed.freeImageSampleLeft >= 0 &&
          parsed.freeImageSampleLeft <= 1 &&
          typeof parsed.isProMember === "boolean"
        ) {
          cachedUser = Object.freeze({
            name: parsed.name,
            email: parsed.email,
            credits: parsed.credits,
            freeImageSampleLeft: parsed.freeImageSampleLeft,
            isProMember: parsed.isProMember,
          });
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

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [serverSession, setServerSession] =
    useState<ServerSession | null>(null);

  const [authLoading, setAuthLoading] =
    useState(!DEMO_AUTH);

  const [authError, setAuthError] =
    useState<string | null>(null);

  const operation = useRef<AuthOperation | null>(null);

  const logoutUnconfirmed = useRef(false);

  const beginOperation = useCallback(
    (next: AuthOperation): boolean => {
      if (operation.current !== null) {
        return false;
      }

      operation.current = next;
      setAuthLoading(true);
      setAuthError(null);

      return true;
    },
    [],
  );

  const endOperation = useCallback(() => {
    operation.current = null;
    setAuthLoading(false);
  }, []);

  const refreshIdentity = useCallback(async () => {
    if (
      DEMO_AUTH ||
      logoutUnconfirmed.current ||
      !beginOperation("refresh")
    ) {
      return;
    }

    try {
      const session = await getServerSession();
      setServerSession(session);
    } catch {
      setServerSession(null);
      setAuthError(
        "Authentication service is unavailable.",
      );
    } finally {
      endOperation();
    }
  }, [beginOperation, endOperation]);

  useEffect(() => {
    if (DEMO_AUTH) return;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Browser storage may be unavailable.
    }

    const timer = window.setTimeout(() => {
      void refreshIdentity();
    }, 0);

    const onFocus = () => {
      void refreshIdentity();
    };

    window.addEventListener("focus", onFocus);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshIdentity]);

  useEffect(() => {
    if (!serverSession) return;

    const expiry = Date.parse(serverSession.expiresAt);

    let timer: number;

    const checkExpiry = () => {
      const remaining = expiry - Date.now();

      if (!Number.isFinite(remaining) || remaining <= 0) {
        setServerSession((current) =>
          current === serverSession ? null : current,
        );

        return;
      }

      timer = window.setTimeout(
        checkExpiry,
        Math.min(remaining, 2147483647),
      );
    };

    timer = window.setTimeout(checkExpiry, 0);

    return () => window.clearTimeout(timer);
  }, [serverSession]);

  const login = async (
    email: string,
    password: string,
  ): Promise<void> => {
    if (DEMO_AUTH) {
      throw new Error("REAL_AUTH_DISABLED_IN_DEMO");
    }

    if (logoutUnconfirmed.current) {
      throw new Error("LOGOUT_CONFIRMATION_REQUIRED");
    }

    if (!beginOperation("login")) {
      throw new Error("AUTH_OPERATION_IN_PROGRESS");
    }

    setServerSession(null);

    try {
      const session = await loginWithEmail(
        email,
        password,
      );

      setServerSession(session);
    } catch {
      setServerSession(null);

      // A failed request may still have created a cookie.
      // Require confirmed logout before another login.
      logoutUnconfirmed.current = true;

      try {
        await logoutServerSession();
        logoutUnconfirmed.current = false;
        setAuthError("Unable to sign in.");
      } catch {
        setAuthError(
          "Authentication state could not be confirmed. Retry logout.",
        );
      }

      throw new Error("LOGIN_FAILED");
    } finally {
      endOperation();
    }
  };

  const googleLogin = async (
    redirectPath: string,
  ): Promise<void> => {
    if (DEMO_AUTH) {
      throw new Error("REAL_AUTH_DISABLED_IN_DEMO");
    }

    if (logoutUnconfirmed.current) {
      throw new Error("LOGOUT_CONFIRMATION_REQUIRED");
    }

    if (!beginOperation("google")) {
      throw new Error("AUTH_OPERATION_IN_PROGRESS");
    }

    try {
      const authorizationUrl =
        await startGoogleSignIn(redirectPath);

      window.location.assign(authorizationUrl);
    } catch {
      setAuthError("Google sign-in is unavailable.");
      throw new Error("GOOGLE_LOGIN_FAILED");
    } finally {
      endOperation();
    }
  };

  const user = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getAuthServerSnapshot,
  );

  const persistUser = (
    profile: UserProfile | null,
  ): boolean => {
    if (!DEMO_AUTH) return false;

    try {
      if (profile) {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(profile),
        );
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }

      window.dispatchEvent(new Event(AUTH_EVENT));

      return true;
    } catch {
      return false;
    }
  };

  const signInWithGoogle = () => {
    if (!DEMO_AUTH) return;

    persistUser({
      name: "Creator Studio",
      email: "creator@gruman.ai",
      freeImageSampleLeft: 1,
      credits: 0,
      isProMember: false,
    });
  };

  const signInWithEmail = (email: string) => {
    if (!DEMO_AUTH) return;

    const displayName =
      email.split("@")[0] || "Creator";

    persistUser({
      name:
        displayName.charAt(0).toUpperCase() +
        displayName.slice(1),
      email,
      freeImageSampleLeft: 1,
      credits: 0,
      isProMember: false,
    });
  };

  const signOut = () => {
    if (DEMO_AUTH) {
      persistUser(null);
      return;
    }

    if (!beginOperation("logout")) {
      setAuthError(
        "Authentication operation in progress. Retry logout.",
      );
      return;
    }

    logoutUnconfirmed.current = true;
    setServerSession(null);

    void logoutServerSession()
      .then(() => {
        logoutUnconfirmed.current = false;
      })
      .catch(() => {
        setAuthError(
          "Server logout could not be confirmed. Please retry.",
        );
      })
      .finally(endOperation);
  };

  const consumeFreeSample = () => {
    if (!DEMO_AUTH) return;

    const current = getAuthSnapshot();

    if (!current) return;

    persistUser({
      ...current,
      freeImageSampleLeft: Math.max(
        0,
        current.freeImageSampleLeft - 1,
      ),
    });
  };

  const addCredits = (amount: number) => {
    if (
      !DEMO_AUTH ||
      !Number.isSafeInteger(amount) ||
      amount <= 0
    ) {
      return;
    }

    const current = getAuthSnapshot();

    if (!current) return;

    const total = current.credits + amount;

    if (!Number.isSafeInteger(total)) return;

    persistUser({
      ...current,
      credits: total,
      isProMember: true,
    });
  };

  const deductCredits = (amount: number): boolean => {
    if (
      !DEMO_AUTH ||
      !Number.isSafeInteger(amount) ||
      amount <= 0
    ) {
      return false;
    }

    const current = getAuthSnapshot();

    if (!current || current.credits < amount) {
      return false;
    }

    return persistUser({
      ...current,
      credits: current.credits - amount,
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isDemoMode: DEMO_AUTH,
        serverSession,
        authLoading,
        authError,
        login,
        googleLogin,
        refreshIdentity,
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

  if (!ctx) {
    throw new Error(
      "useAuth must be used inside AuthProvider",
    );
  }

  return ctx;
}
