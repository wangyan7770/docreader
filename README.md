# DocReader

把 Word（.docx）转换成「像看小说一样舒服」的电子书阅读器，手机 / 网页通用。

- 导入 .docx 文件 → 在浏览器本地识别书名、封面和章节。封面显示在书架，阅读正文跳过插图。
- 支持按章跳转、左右翻页或连续滚动，底部显示时间和阅读进度。字号、行距、字距和阅读主题可调。
- 数据全部存在本地（IndexedDB），支持离线阅读、进度续读
- PWA：手机「添加到主屏幕」可当 App 用

## 技术栈

- Next.js 15（App Router）+ React + TypeScript，纯前端
- `mammoth` 解析 .docx（浏览器端）
- IndexedDB 存储书籍与进度，localStorage 存阅读设置
- CSS 多列实现分页

## 本地运行

```bash
npm install
npm run dev        # 开发：http://localhost:3000
npm run ip         # 查看局域网地址（手机同 WiFi 访问）
```

## 部署

### GitHub Pages（当前方案，免费、无需服务器）

仓库 push 到 `master` 后，`.github/workflows/deploy.yml` 会自动构建并部署：

- 线上地址：https://wangyan7770.github.io/docreader/
- 首次使用需在仓库 **Settings → Pages → Source** 选择 **GitHub Actions**
- 构建时通过 `NEXT_PUBLIC_BASE_PATH=/docreader` 为资源加上子路径前缀

### 其他静态托管（Vercel / Netlify）

```bash
npm run build      # 生成 out/ 静态站点
```

将 `out/` 文件夹拖到 [Netlify Drop](https://app.netlify.com/drop)，或用 Vercel 导入本仓库即可（根路径部署，无需设置 `NEXT_PUBLIC_BASE_PATH`）。

### 本地验证子路径构建

```bash
# Git Bash / macOS / Linux
NEXT_PUBLIC_BASE_PATH=/docreader npm run build
# Windows PowerShell
$env:NEXT_PUBLIC_BASE_PATH="/docreader"; npm run build
```
