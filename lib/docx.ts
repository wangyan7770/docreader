import type { TocItem } from "./types";

export interface ConvertResult {
  html: string;
  toc: TocItem[];
  title: string;
}

/**
 * 用 mammoth 把 .docx 转成结构化 HTML。
 * - 图片内联为 base64，保证整本书自包含、可离线存进 IndexedDB
 * - 标题样式（Heading 1~6）自动映射为 h1~h6
 * - 后处理：给每个顶层块加 data-idx（用于进度定位）、给标题加锚点 id（用于目录跳转）
 */
export async function convertDocx(file: File): Promise<ConvertResult> {
  const arrayBuffer = await file.arrayBuffer();
  // 动态导入，避免 SSR 阶段加载 mammoth（纯客户端使用）
  const mammoth = await import("mammoth");

  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      convertImage: mammoth.images.imgElement((image) =>
        image.read("base64").then((data) => ({
          src: `data:${image.contentType};base64,${data}`,
        }))
      ),
    }
  );

  return postProcess(result.value, file.name);
}

function postProcess(rawHtml: string, fileName: string): ConvertResult {
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const body = doc.body;
  const toc: TocItem[] = [];
  let title = "";
  let idx = 0;

  // 去掉正文前的「封面 + 文档自带目录 + 版权页」，仅保留封面图，
  // 让正文直接从第一章开始（文档自带目录与 App 目录面板重复）
  const initialChildren = Array.from(body.children);
  const firstHeadingIdx = initialChildren.findIndex((el) =>
    /^h[1-6]$/.test(el.tagName.toLowerCase())
  );
  if (firstHeadingIdx > 0) {
    const cover = initialChildren
      .slice(0, firstHeadingIdx)
      .find((el) => el.querySelector("img"));
    initialChildren.slice(0, firstHeadingIdx).forEach((el) => el.remove());
    if (cover) body.insertBefore(cover, body.firstChild);
  }

  const topLevel = Array.from(body.children);
  for (const el of topLevel) {
    el.setAttribute("data-idx", String(idx++));
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = parseInt(tag.charAt(1), 10);
      // 目录面板只收录前 3 层（篇/章/节），第 4、5 层细目（97 个）不进入目录
      if (level <= 3) {
        const text = (el.textContent || "").trim();
        const id = `toc-${toc.length}`;
        el.setAttribute("id", id);
        toc.push({ id, level, text });
        if (!title && level === 1 && text) title = text;
      }
    }
  }

  if (!title) title = fileName.replace(/\.(docx?)$/i, "");

  return { html: body.innerHTML, toc, title };
}
