export type MediaType = "image" | "video" | "audio";

export interface AssetItem {
  id: string;
  title: string;
  handle: string;
  type: MediaType;
  modeTag: string;
  category: "creations" | "references" | "starter";
  starred: boolean;
  url: string;
  prompt: string;
  date: string;
}

export const INITIAL_ASSETS: AssetItem[] = [
  {
    id: "1",
    title: "Solaris Desert Traveler",
    handle: "@solaris_hero",
    type: "image",
    modeTag: "T2I • FLUX PRO",
    category: "creations",
    starred: true,
    url: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?q=80&w=800&auto=format&fit=crop",
    prompt: "A lone traveler standing above golden dunes at dusk, 8k cinematic",
    date: "Today",
  },
  {
    id: "2",
    title: "Cyber Editorial Portrait",
    handle: "@aria_subject",
    type: "image",
    modeTag: "REF • SUBJECT",
    category: "references",
    starred: true,
    url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=800&auto=format&fit=crop",
    prompt: "Editorial studio portrait with warm sand key light, sharp eyes",
    date: "Today",
  },
  {
    id: "3",
    title: "Midnight Neon Alley",
    handle: "@tokyo_scene",
    type: "video",
    modeTag: "T2V • GRUMAN 4.0",
    category: "creations",
    starred: false,
    url: "https://images.unsplash.com/photo-1542051841857-5f90071e7989?q=80&w=800&auto=format&fit=crop",
    prompt: "Slow dolly push through rain-slicked midnight alleyway",
    date: "Yesterday",
  },
  {
    id: "4",
    title: "Deep Cinema Sub-Pulse",
    handle: "@sub_bass_sfx",
    type: "audio",
    modeTag: "T2A • NEURAL SFX",
    category: "references",
    starred: false,
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    prompt: "Deep atmospheric cinema bass pulse with metallic riser",
    date: "Starter Kit",
  },
  {
    id: "5",
    title: "Obsidian Architecture",
    handle: "@monolith_ref",
    type: "image",
    modeTag: "STARTER • REF",
    category: "starter",
    starred: false,
    url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop",
    prompt: "Minimalist obsidian monument in misty horizon, warm sand rim light",
    date: "Starter Kit",
  },
  {
    id: "6",
    title: "Orbital Horizon Sweep",
    handle: "@orbit_4k",
    type: "video",
    modeTag: "STARTER • I2V",
    category: "starter",
    starred: true,
    url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=800&auto=format&fit=crop",
    prompt: "High-altitude orbital sweep over glowing earth curvature",
    date: "Starter Kit",
  },
];

const STORAGE_KEY = "gruman_assets_vault_v1";

export function loadVaultAssets(): AssetItem[] {
  if (typeof window === "undefined") return INITIAL_ASSETS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_ASSETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_ASSETS;
  } catch {
    return INITIAL_ASSETS;
  }
}

export function saveVaultAssets(items: AssetItem[]): void {
  if (typeof window === "undefined") {
    throw new Error("Asset storage is unavailable on the server.");
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event("gruman-vault-updated"));
}
export function subscribeVaultAssets(
  onStoreChange: () => void
): () => void {
  const handleStorageChange = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorageChange);
  window.addEventListener("gruman-vault-updated", onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorageChange);
    window.removeEventListener("gruman-vault-updated", onStoreChange);
  };
}

let cachedRaw: string | null | undefined;
let cachedAssets: AssetItem[] = INITIAL_ASSETS;

export function getVaultSnapshot(): AssetItem[] {
  if (typeof window === "undefined") return INITIAL_ASSETS;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedAssets = loadVaultAssets();
    }

    return cachedAssets;
  } catch {
    return INITIAL_ASSETS;
  }
}

export function getVaultServerSnapshot(): AssetItem[] {
  return INITIAL_ASSETS;
}