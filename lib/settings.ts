import type { FontKey, ReaderSettings, ThemeKey } from "./types";

export const THEMES: Record<
  ThemeKey,
  { name: string; bg: string; fg: string; sub: string }
> = {
  light: { name: "浅色", bg: "#ffffff", fg: "#1f2328", sub: "#8b8f96" },
  sepia: { name: "米黄", bg: "#f5ecd9", fg: "#4a3f2f", sub: "#9a8f7c" },
  dark: { name: "深色", bg: "#16181c", fg: "#c8ccd2", sub: "#6b6f76" },
  black: { name: "纯黑", bg: "#000000", fg: "#9aa0a6", sub: "#4d5156" },
};

export const FONTS: Record<FontKey, { name: string; stack: string }> = {
  system: {
    name: "默认",
    stack:
      '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  },
  serif: {
    name: "宋体",
    stack:
      '"Source Han Serif SC", "Noto Serif SC", "Songti SC", SimSun, "STSong", serif',
  },
  sans: {
    name: "黑体",
    stack:
      '"Source Han Sans SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  },
  kai: {
    name: "楷体",
    stack: '"Kaiti SC", "STKaiti", KaiTi, "AR PL UKai CN", serif',
  },
};

const STORAGE_KEY = "docreader:settings";

export const DEFAULT_SETTINGS: ReaderSettings = {
  mode: "paged",
  fontSize: 18,
  lineHeight: 1.9,
  letterSpacing: 0.5,
  paraSpacing: 0.6,
  marginX: 24,
  fontFamily: "system",
  theme: "sepia",
  pageAnim: "slide",
};

export function loadSettings(): ReaderSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const { marginY: _oldMarginY, ...saved } = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: ReaderSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
