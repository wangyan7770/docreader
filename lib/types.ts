export interface TocItem {
  id: string;
  level: number; // 1-6, maps to h1-h6
  text: string;
}

export interface Book {
  id: string;
  title: string;
  fileName: string;
  /** 转换后的完整 HTML（图片已内联为 base64），可直接注入阅读器 */
  html: string;
  toc: TocItem[];
  /** 封面配色：用标题 hash 出的色相 */
  hue: number;
  author?: string;
  /** 上次阅读到的块索引（data-idx），用于恢复进度 */
  progressIdx: number;
  /** 粗略进度百分比 0-100 */
  progressPercent: number;
  createdAt: number;
  updatedAt: number;
}

export type ThemeKey = "light" | "sepia" | "dark" | "black";
export type PageMode = "paged" | "scroll";
export type FontKey = "system" | "serif" | "sans" | "kai";

export interface ReaderSettings {
  mode: PageMode;
  fontSize: number; // px
  lineHeight: number; // 倍数
  letterSpacing: number; // px
  paraSpacing: number; // em
  marginX: number; // px，左右页边距
  marginY: number; // px，上下页边距
  fontFamily: FontKey;
  theme: ThemeKey;
  pageAnim: "none" | "slide";
}
