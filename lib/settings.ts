import type { FontKey, ReaderSettings, ThemeKey } from "./types";

export const THEMES: Record<
  ThemeKey,
  { name: string; bg: string; fg: string; sub: string }
> = {
  light: { name: "浅色", bg: "#f3f3f3", fg: "#292929", sub: "#606060" },
  sepia: { name: "米黄", bg: "#f5ecd9", fg: "#4a3f2f", sub: "#71634f" },
  dark: { name: "深色", bg: "#16181c", fg: "#dcdfe3", sub: "#a7aab0" },
  black: { name: "纯黑", bg: "#000000", fg: "#d9d9d9", sub: "#a3a3a3" },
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
  theme: "light",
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
