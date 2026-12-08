import type { TocItem } from "./types";

export interface ConvertResult {
  html: string;
  toc: TocItem[];
  title: string;
  cover?: string;
}

const chapterNumber = /^第\s*([0-9零〇一二两兩三四五六七八九十百千万萬]+)\s*[章节節回]/;
const coverMimeTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp"]);

export async function convertDocx(file: File): Promise<ConvertResult> {
  const arrayBuffer = await file.arrayBuffer();
  const [mammoth, { default: JSZip }] = await Promise.all([import("mammoth"), import("jszip")]);
  const parser = new DOMParser();
  const metadata = JSZip.loadAsync(arrayBuffer)
    .then((archive) => archive.file("docProps/core.xml")?.async("string"))
    .then((xml) => xml ? parser.parseFromString(xml, "application/xml") : undefined)
    .then((doc) => doc?.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "title")[0]?.textContent?.trim())
    .catch(() => undefined);

  const coverReaders = new Map<string, () => Promise<string>>();
  let imageIndex = 0;
  const result = await mammoth.convertToHtml({ arrayBuffer }, {
    idPrefix: "word-",
    includeEmbeddedStyleMap: false,
    styleMap: [
      "p[style-name='Title'] => p.book-title:fresh",
      "p[style-name='标题'] => p.book-title:fresh",
      ...Array.from({ length: 9 }, (_, i) => `p[style-name='TOC ${i + 1}'] => !`),
    ],
    convertImage: mammoth.images.imgElement(async (image) => {
      const src = `data:,reader-image-${imageIndex++}`;
      if (coverMimeTypes.has(image.contentType)) {
        coverReaders.set(src, async () => `data:${image.contentType};base64,${await image.readAsBase64String()}`);
      }
      return { src };
    }),
  });

  const { body } = parser.parseFromString(result.value, "text/html");
  const firstBlock = body.firstElementChild;
  const coverBlock = firstBlock?.matches(".book-title") ? firstBlock.nextElementSibling : firstBlock;
  const coverSource = coverBlock?.textContent?.trim() ? null : coverBlock?.querySelector("img")?.getAttribute("src");
  const cover = coverSource ? await coverReaders.get(coverSource)?.().catch(() => undefined) : undefined;
  const explicitTitle = body.querySelector(".book-title")?.textContent?.trim();

  for (const image of body.querySelectorAll("img")) {
    const block = image.closest("p");
    image.remove();
    if (block && !block.textContent?.trim() && !block.querySelector("img")) block.remove();
  }
  // Mammoth preserves Word hyperlinks. Only keep document bookmarks and ordinary web links.
  for (const link of body.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href")?.trim() ?? "";
    if (!/^(?:#|https?:\/\/|mailto:)/i.test(href)) link.removeAttribute("href");
  }

  if (!body.textContent?.trim()) throw new Error("没有识别到可阅读的文字");

  const title = (await metadata) || explicitTitle || file.name.replace(/\.docx$/i, "");
  const toc = identifyChapters(body);
  Array.from(body.children).forEach((el, idx) => el.setAttribute("data-idx", String(idx)));
  return { html: body.innerHTML, toc, title, cover };
}

function identifyChapters(body: HTMLElement): TocItem[] {
  const blocks = Array.from(body.children);
  const candidates = blocks.flatMap((el, index) => {
    const text = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const normalized = text.normalize("NFKC");
    const chapter = chapterNumber.test(normalized) ? normalized.replace(/\s/g, "") : undefined;
    const level = /^H[1-3]$/.test(el.tagName) || (chapter && /^H[4-6]$/.test(el.tagName))
      ? Math.min(3, Number(el.tagName[1]))
      : 0;
    const isPlainHeading = el.tagName === "P" && chapter && text.length <= 68 && !/[。！？!?；;]$/.test(text);
    if (!text || (!level && !isPlainHeading)) return [];
    return [{ el, index, text, level, chapter }];
  });

  // Plain-text tables of contents can repeat the numbered titles. Prefer Word headings,
  // then a title followed by prose, and use the later occurrence when those cues are equal.
  const numbered = new Map<string, { index: number; score: number }>();
  for (const { chapter, index, level } of candidates) {
    if (!chapter) continue;
    const followedByProse = blocks.slice(index + 1, index + 4).some((el) => (el.textContent?.trim().length ?? 0) >= 75);
    const score = (level ? 2 : 0) + Number(followedByProse);
    if (score >= (numbered.get(chapter)?.score ?? -1)) numbered.set(chapter, { index, score });
  }

  const toc: TocItem[] = [];
  for (const { el, index, text, chapter, level } of candidates) {
    if (!level && chapter && numbered.get(chapter)?.index !== index) continue;
    const heading = level ? el : body.ownerDocument.createElement("h2");
    if (!level) {
      heading.append(...el.childNodes);
      el.replaceWith(heading);
    }
    const id = `toc-${toc.length}`;
    heading.id = id;
    heading.setAttribute("data-chapter", "");
    toc.push({ id, text, level: level || 2 });
  }
  return toc;
}
