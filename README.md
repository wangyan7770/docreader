# DocReader

把 Word（.docx）转换成「像看小说一样舒服」的电子书阅读器，手机 / 网页通用。

- 上传 Word 文件 → 在浏览器本地转成电子书（图片内联，文件不上传服务器）
- 像微信读书/番茄小说一样：翻页、字号/行距/字距可调、四种主题、自动生成目录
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

静态导出 + 部署到 Vercel / Netlify：

```bash
npm run build      # 生成 out/ 静态站点
```

将 `out/` 文件夹拖到 [Netlify Drop](https://app.netlify.com/drop)，或用 Vercel 导入本仓库即可。
