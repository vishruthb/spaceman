// The download button, for the visitor's platform: on a Mac the zip for its chip, with a menu to pick
// Apple silicon or Intel (Safari can't tell them apart), and otherwise a way to get the link to one.
// Every state has the same height and one line under it, so switching after hydration doesn't move
// the page.
import { useEffect, useRef, useState } from "react";
import { isMac, pickArch, useArch, usePlatform, type Platform } from "./platform";
import { ARCHS, downloadUrl, MIN_MACOS_LABEL, RELEASE_VERSION, SITE_URL, type Arch } from "./release";

// every state of the button, then its light face and the shadow under the whole pill
const BASE =
  "inline-flex h-11 items-center justify-center text-[15px] font-medium tracking-[-0.01em] whitespace-nowrap duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const FACE = "bg-[#f3f4f6] text-[#0d0e11] hover:bg-white";
const SHADOW = "shadow-[0_1px_1px_rgba(0,0,0,.35),0_10px_24px_-10px_rgba(255,255,255,.25)]";
// the two halves of the Mac button: the download, and the chip menu
const HALF = `${BASE} ${FACE} transition-colors focus-visible:z-10`;

// where the block sits, and so which edge of the button the chip menu hangs from
const ALIGN = {
  start: { block: "items-start", menu: "left-0" },
  center: { block: "items-center text-center", menu: "left-1/2 -translate-x-1/2" },
  // on the right from md up, as in the download section
  end: { block: "items-start md:items-end", menu: "left-0 md:right-0 md:left-auto" },
};

export function downloadNote(p: Platform, arch: Arch): string {
  switch (p.kind) {
    case "mac":
      return `Version ${RELEASE_VERSION} · ${MIN_MACOS_LABEL} · ${ARCHS[arch].label}`;
    case "mac-old":
      return `Needs ${MIN_MACOS_LABEL}. This Mac has macOS ${p.version}.`;
    case "mobile":
      return "Spaceman runs on your Mac.";
    default:
      return `Spaceman is for Macs with ${MIN_MACOS_LABEL}.`;
  }
}

export function DownloadGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 1.75v7.5M3.75 6.25 7 9.5l3.25-3.25M2.25 12.25h9.5" />
    </svg>
  );
}

// The Mac button: the zip for the chosen chip, and a menu with both. Choosing one downloads it and
// moves the rest of the page (the note, the Terminal command, the checksum) to that chip.
function MacDownload({ menu }: { menu: string }) {
  const arch = useArch();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className={`relative inline-flex rounded-full transition-transform duration-150 has-[>a:active]:scale-[0.98] ${SHADOW}`}>
      <a href={downloadUrl(arch)} className={`${HALF} gap-2 rounded-l-full pr-4 pl-6`}>
        <DownloadGlyph />
        Download for macOS
      </a>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Choose your Mac's chip (${ARCHS[arch].label} selected)`}
        onClick={() => setOpen((was) => !was)}
        className={`${HALF} w-10 rounded-r-full border-l border-black/10 pr-1`}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}>
          <path d="m2.75 4.5 3.25 3.25L9.25 4.5" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Download for"
          className={`absolute ${menu} z-30 flex w-72 flex-col rounded-2xl bg-[#17181c]/95 p-1.5 text-left shadow-[inset_0_0_0_1px_rgba(255,255,255,.1),0_18px_40px_-12px_rgba(0,0,0,.7)] backdrop-blur-xl`}
        >
          {(Object.keys(ARCHS) as Arch[]).map((option) => (
            <a
              key={option}
              role="menuitemradio"
              aria-checked={option === arch}
              href={downloadUrl(option)}
              onClick={() => {
                pickArch(option);
                setOpen(false);
              }}
              className="flex h-[52px] items-center justify-between gap-3 rounded-xl px-3 transition-colors hover:bg-white/[0.08] focus-visible:bg-white/[0.08] focus-visible:outline-none"
            >
              <span className="flex flex-col">
                <span className="text-[14px] leading-5 font-medium text-[#f3f4f6]">Mac with {ARCHS[option].label}</span>
                <span className="text-[12px] leading-4 text-[#9a9ca3]">{ARCHS[option].chips}</span>
              </span>
              {option === arch && (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#f3f4f6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m3 7.5 2.75 2.75L11 4.5" />
                </svg>
              )}
            </a>
          ))}
          <p className="mx-3 mt-1.5 border-t border-white/[0.07] pt-2.5 pb-1.5 text-[12px] leading-4 text-[#6b6e76]">Not sure? Apple menu › About This Mac.</p>
        </div>
      )}
    </div>
  );
}

// `menu` is the side of the button the chip menu opens on: up in the hero, where the button sits at
// the bottom of the still.
export function Download({ align = "start", note = true, menu = "down" }: { align?: keyof typeof ALIGN; note?: boolean; menu?: "up" | "down" }) {
  const p = usePlatform();
  const arch = useArch();
  const [sent, setSent] = useState(false);
  const share = async () => {
    const data = { title: "Spaceman", text: "Spaceman, a tiling window manager for macOS", url: SITE_URL };
    try {
      if (p.kind === "mobile" && navigator.share) await navigator.share(data);
      else await navigator.clipboard.writeText(SITE_URL);
      setSent(true);
      window.setTimeout(() => setSent(false), 1800);
    } catch {
      // the share sheet was dismissed
    }
  };
  const button = isMac(p) ? (
    <MacDownload menu={`${menu === "up" ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]"} ${ALIGN[align].menu}`} />
  ) : (
    <button type="button" onClick={share} className={`${BASE} ${FACE} ${SHADOW} rounded-full px-6 transition-[background-color,transform] active:scale-[0.98]`}>
      {sent ? "Link copied" : p.kind === "mobile" ? "Send yourself the link" : "Copy the link for your Mac"}
    </button>
  );
  return (
    <div className={`flex flex-col gap-3 ${ALIGN[align].block}`}>
      {button}
      {note && <p className="h-5 text-[13px] leading-5 text-[#9a9ca3] tabular-nums">{downloadNote(p, arch)}</p>}
    </div>
  );
}

// the header's small button: the zip on a Mac, the download section anywhere else
export function HeaderDownload() {
  const p = usePlatform();
  const arch = useArch();
  return (
    <a
      href={isMac(p) ? downloadUrl(arch) : "#download"}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.1] px-3.5 text-[13px] font-medium text-[#f3f4f6] shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)] backdrop-blur-md backdrop-saturate-150 transition-colors hover:bg-white/[0.16] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
    >
      Download
    </a>
  );
}
