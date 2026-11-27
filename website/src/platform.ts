// Which download the visitor can use. The prerendered page assumes an Apple silicon Mac (most visitors);
// guess() runs before the first paint after hydration and refine() asks Chromium's client hints for the
// chip and the macOS version. Nothing else names the chip reliably (Safari reports every Mac as Intel),
// so without hints a Mac keeps the Apple silicon download and the visitor can pick the Intel one
// (pickArch). ?platform=mac|mac-intel|mac-old|windows|linux|mobile forces a state.
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { Arch } from "./release";

export type Platform =
  | { kind: "mac"; arch: Arch }
  | { kind: "mac-old"; arch: Arch; version: string }
  | { kind: "windows" }
  | { kind: "linux" }
  | { kind: "mobile" };

export const MIN_MACOS = 14;

type HintData = {
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string; platformVersion?: string }>;
};

const hints = () => (navigator as Navigator & { userAgentData?: HintData }).userAgentData;

function forced(): Platform | undefined {
  const p = new URLSearchParams(location.search).get("platform");
  if (p === "mac") return { kind: "mac", arch: "arm64" };
  if (p === "mac-intel") return { kind: "mac", arch: "x64" };
  if (p === "mac-old") return { kind: "mac-old", arch: "arm64", version: "13" };
  if (p === "windows" || p === "linux" || p === "mobile") return { kind: p };
  return undefined;
}

export function guess(): Platform {
  const f = forced();
  if (f) return f;
  const ua = navigator.userAgent;
  const hint = hints()?.platform ?? "";
  if (/iPhone|iPod|iPad|Android/.test(ua) || hints()?.mobile) return { kind: "mobile" };
  // iPadOS asks for the desktop site
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return { kind: "mobile" };
  if (/Windows/.test(ua) || hint === "Windows") return { kind: "windows" };
  if (/Mac OS X|Macintosh/.test(ua) || hint === "macOS") return { kind: "mac", arch: "arm64" };
  return { kind: "linux" };
}

async function refine(p: Platform): Promise<Platform> {
  if (p.kind !== "mac" || forced()) return p;
  const data = hints();
  if (!data?.getHighEntropyValues) return p;
  try {
    const { architecture, platformVersion } = await data.getHighEntropyValues(["architecture", "platformVersion"]);
    const arch = architecture === "x86" ? "x64" : "arm64";
    const major = Number(platformVersion?.split(".")[0]);
    if (major && major < MIN_MACOS) return { kind: "mac-old", arch, version: String(major) };
    return { kind: "mac", arch };
  } catch {
    // no hints: keep the guess
  }
  return p;
}

const same = (a: Platform, b: Platform) => JSON.stringify(a) === JSON.stringify(b);
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// One store for the page: the platform, detected once however many components ask, and the chip the
// visitor picked from the download menu.
const ASSUMED: Platform = { kind: "mac", arch: "arm64" };
let platform: Platform = ASSUMED;
let picked: Arch | undefined;
let detecting = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = () => listeners.forEach((listener) => listener());

function setPlatform(next: Platform) {
  if (same(platform, next)) return;
  platform = next;
  emit();
}

function detect() {
  if (detecting) return;
  detecting = true;
  const g = guess();
  setPlatform(g);
  void refine(g).then(setPlatform);
}

export function usePlatform(): Platform {
  const p = useSyncExternalStore(subscribe, () => platform, () => ASSUMED);
  useIsoLayoutEffect(detect, []);
  return p;
}

export const isMac = (p: Platform): p is Extract<Platform, { arch: Arch }> => p.kind === "mac" || p.kind === "mac-old";

// The chip the downloads on the page are for: the visitor's pick, else the detected one. One pick
// moves every button, the Terminal command and the checksum link together.
export function useArch(): Arch {
  const p = usePlatform();
  const pick = useSyncExternalStore(subscribe, () => picked, () => undefined);
  return pick ?? (isMac(p) ? p.arch : "arm64");
}

export function pickArch(arch: Arch) {
  picked = arch;
  emit();
}
