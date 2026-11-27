// The release the site offers. The page and its JSON-LD (vite.config.ts) read from here; public/llms.txt
// and public/llms-full.txt repeat the version and downloads by hand.
export const RELEASE_VERSION = "0.3.7";
export const MIN_MACOS_LABEL = "macOS 14 or later";
export const SITE_URL = "https://anoma.ly/spaceman/";

// One build per chip, each a release-service target named macos-<arch> (worker.ts redirects to it).
export const ARCHS = {
  arm64: { label: "Apple silicon", chips: "M1 or later" },
  x64: { label: "Intel", chips: "Core or Xeon" },
};
export type Arch = keyof typeof ARCHS;
export const downloadUrl = (arch: Arch) => `${SITE_URL}download/macos-${arch}`;
export const checksumUrl = (arch: Arch) => `${downloadUrl(arch)}.sha256`;
export const installCommand = (arch: Arch) => `curl -fL ${downloadUrl(arch)} \\
  -o /tmp/Spaceman.zip && ditto -x -k /tmp/Spaceman.zip /Applications \\
  && open /Applications/Spaceman.app`;
