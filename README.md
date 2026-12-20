# AI娘图鉴 · ai-musume

> 各家 AI 的同人拟人化设定集：**统一的提示词分层模板 + 能安装到桌面的离线图鉴**。

[![PWA](https://img.shields.io/badge/PWA-ready-8b6cf6)](./manifest.webmanifest)
[![License: MIT](https://img.shields.io/badge/code-MIT-10a37f)](./LICENSE)
[![Content: CC BY-NC-SA 4.0](https://img.shields.io/badge/content-CC%20BY--NC--SA%204.0-d97757)](./LICENSE-CONTENT.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-e8798a)](./CONTRIBUTING.md)

<p align="center">
  <a href="./docs/ai-musume-intro.mp4"><b>▶ 观看 60 秒介绍视频（1080p · 中文旁白 · 原创配乐）</b></a>
</p>

<p align="center">
  <img src="./docs/preview-home.jpg" alt="AI娘图鉴首页截图" width="100%">
</p>

<p align="center">
  <img src="./docs/preview-detail.jpg" alt="形象详情弹窗截图" width="82%">
</p>

## 这是什么

把散落在各家 AI 产品上的“拟人化想象”整理成一份可复现、可贡献、可浏览的设定集：

- **角色设定结构化**：每位 AI 娘一个 `characters/<id>.json`，外貌锚点与服装变体分开写。
- **提示词分层拼装**：`身份层 + 形象层 + 风格层`，保证换了 JK、礼服、Q 版还是同一个人。
- **图鉴应用**：纯静态 PWA，无需后端、无需构建；支持筛选、搜索、随机抽卡、收藏、深浅色、一键复制完整提示词与负面提示词。
- **访客修改（投稿）**：任意形象详情页点“✎ 修改此形象”，在表单里改完即可一键生成 GitHub Issue 投稿，或复制投稿内容转发给审核者。
- **访客新增角色**：首页筛选栏点“＋ 新增角色”，填写角色设定、配色与初始形象，厂商可在下拉里选择已有厂商或选“＋ 新建厂商…”直接新建，同样走 GitHub Issue 投稿；通过审核后自动创建 `characters/<id>.json` 并上线（站内暂不支持上传立绘）。
- **厂商标识**：筛选栏、详情页与新增表单使用各厂商官方品牌 SVG Logo（取自开源图标库 [LobeHub Icons](https://github.com/lobehub/lobe-icons)，版权归各厂商所有），覆盖 14 家厂商；新建厂商自动生成首字母徽章并自动加入筛选栏。
- **站内审核台**：仓库所有者在网页里填入 GitHub 细粒度令牌，就能看到每条投稿的字段级 diff（新增角色会列出完整新增内容），点“通过并发布”直接提交到仓库并关闭 Issue，或填写原因驳回。审核台最多显示 30 条待审核投稿。
- **收录上限**：图鉴最多收录 **120 位角色**，构建脚本与审核台都会校验名额。
- **离线可安装**：用 Edge / Chrome 打开后可“安装为应用”，桌面独立窗口运行；Service Worker 缓存页面与已看过的图片。
- **零依赖**：前端原生 HTML/CSS/JS；构建清单与测试只需要 Node 18+。

## 修改与审核是怎么运转的

整个流程不需要任何服务器，全部跑在 GitHub Pages + GitHub REST API 上：

```
访客 → 详情页「✎ 修改此形象」或首页「＋ 新增角色」→ 填写表单 → 打开预填好的 GitHub Issue → 提交
                                                      ↓
仓库所有者 → 网站「审核台」→ 连接细粒度令牌 → 查看 diff
                                                      ├─ ✓ 通过并发布：修改写回 characters/*.json，新增则创建 characters/<id>.json → 关闭 Issue → Actions 自动重建清单并上线
                                                      └─ ✕ 驳回并关闭：评论原因并关闭 Issue
```

**体验审核台**：打开 `index.html?open=review&demo=1` 可以直接看演示界面（演示数据不会真的调用 GitHub API，含一条“新增角色”示例）；`index.html?open=edit&key=claude-jk` 可直接打开某套形象的修改表单；`index.html?open=new` 可直接打开新增角色表单。

<p align="center">
  <img src="./docs/preview-edit.jpg" alt="修改形象表单截图" width="47%">
  <img src="./docs/preview-creator.jpg" alt="新增角色表单截图" width="47%">
</p>
<p align="center">
  <img src="./docs/preview-review.jpg" alt="投稿审核台截图（含新增角色审核项）" width="82%">
</p>

**连接真实仓库**（仅仓库所有者需要）：

1. 打开 GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token。
2. Repository access 选 **Only select repositories**，勾选 `你的用户名/ai-musume`。
3. Repository permissions：`Contents` 设为 **Read and write**，`Issues` 设为 **Read and write**。
4. 打开网站右上角 **审核台**，粘贴 `github_pat_…` 令牌并点“保存并验证”。

令牌只保存在当前浏览器的 `localStorage` 里，直接由浏览器调用 `api.github.com`；在公共电脑上用完请点“退出审核”清除。

**规则与限制**

- 访客修改只能改以下白名单字段：角色 `name / alias / tagline / personality / identity`，形象 `name / tags / prompt`；立绘、配色、id 等不通过修改投稿改动（改用 PR）。
- 新增角色可填写：角色 ID（2–20 位小写字母/数字/连字符）、名称、别名、厂商、产品、主页、主色/辅色/点缀色、一句话印象、性格设定、身份锚点、画风，以及一套默认形象（`id` 固定为 `default`，含名称、标签、服装描述）。角色 ID 不能与现有角色重复，审核台发布前会再次校验；新增角色的 `order` 统一为 `999`，排在图鉴末尾。
- 每条投稿都有长度与标签数量校验；与线上内容完全一致的修改无法通过，只能驳回关闭。
- 收录上限 120 位角色（`scripts/build_manifest.mjs` 与 `assets/review-core.js` 中的 `MAX_CHARACTERS`），达到上限后首页“＋ 新增角色”按钮会禁用、审核台也会拒绝新增；审核台单次最多列出 30 条待审核投稿（`MAX_REVIEW_ITEMS`）。
- 通过审核后由 GitHub Actions 自动运行 `node scripts/build_manifest.mjs`、把更新后的 `data/manifest.json` 提交回 `main` 并重新部署 Pages，通常 1 分钟左右生效。

## 在线体验与本地运行

部署到 GitHub Pages 后直接访问：`https://<你的用户名>.github.io/ai-musume/`。

本地预览（不要直接双击 `index.html`，浏览器会拦截 `fetch`）：

```powershell
# 任选其一
python -m http.server 5173
npx serve .
# 然后打开 http://localhost:5173
```

修改了 `characters/*.json` 或 `prompts/*` 之后，重新生成清单并跑一遍测试：

```powershell
node scripts/build_manifest.mjs
node scripts/test_review_core.mjs
```

## 收录角色

| AI 娘 | 别名 | 厂商 | 配色 | 形象 |
| --- | --- | --- | --- | --- |
| Claude 娘 | 克莱尔 | Anthropic | 陶土橙 · 米白 · 暖棕 | 基础装 / JK 制服 / 咖啡店店员 |
| DeepSeek 娘 | 小鲸 | 深度求索 | 深海蓝 · 浅天蓝 · 浪花白 | 基础装 / JK 制服 / 实验室白大褂 |
| 豆包娘 | 豆豆 | 字节跳动 | 暖棕 · 围巾红 · 墨黑 | 基础装 / JK 制服 / 春游装 |
| Kimi 娘 | 月见 | 月之暗面 | 月夜紫 · 银白 · 深空紫 | 基础装 / JK 制服 / 月夜礼服 |
| GPT 娘 | 小 G | OpenAI | 青绿 · 炭黑 · 雾白 | 基础装 / JK 制服 / 职场西装 |
| Gemini 娘 | 星野 | Google | 星紫 · 霞粉 · 天蓝 | 基础装 / JK 制服 / 星空礼服 |
| 豆包 Seed 娘 | 小 Seed | 字节跳动 | 紫罗兰 · 青蓝 · 浪花白 | 基础装 |
| 千问娘 | 通义 | 阿里巴巴 | 紫藤蓝 · 月白 · 靛蓝 | 基础装 |
| Grok 娘 | 格萝 | xAI | 曜石黑 · 古金 · 酒红 | 基础装 |
| MiniMax 娘 | 小海螺 | MiniMax | 珊瑚橙 · 樱桃粉 · 奶油白 | 基础装 |
| GLM 娘 | 小狐 | 智谱 | 墨黑 · 霜白 · 湛蓝 | 基础装 / GLM 5.3 发布贺图 / 图书馆限定 |
| Perplexity 娘 | 困惑娘 | Perplexity | 松石青 · 墨绿 · 米白 · 黄铜 | 基础装 |
| 文心娘 | 言言 | 百度 | 宝蓝 · 蓝紫 · 霜白 · 绯红 | 基础装 |
| Mistral 娘 | 法棍猫猫 | Mistral AI | 蜜金橙 · 深红 · 象牙白 · 法棍金 | 基础装 |
| Llama 娘 | 羊驼娘 | Meta | 雾白 · 雾蓝 · 浅驼 | 基础装 |

共 15 位角色、29 套形象、14 家厂商，其中 21 张立绘已收录在 `images/`（其余形象保留提示词与占位卡片）。豆包娘（官方 3D 红围巾形象）与豆包 Seed 娘（紫青长发抱豆包玩偶）为两位独立角色。欢迎按提示词生成新立绘后提交 PR，或通过站内“✎ 修改此形象”补充、修订提示词。

## 提示词怎么拼

```
{identity}。{variant.prompt}。{styles[style].prompt}。全年龄向。
```

- **身份层** `identity`：只写不随衣服变化的外貌锚点（发型、发色、瞳色、发饰、气质）。
- **形象层** `variant.prompt`：只写当前这套服装、道具、动作。
- **风格层** `prompts/styles.json`：画风与构图，按角色的 `style` 字段选用。
- **负面提示词** `prompts/negative.txt`：全局共用。

详细规范见 [`prompts/README.md`](./prompts/README.md)。

## 仓库结构

```
ai-musume/
├─ index.html                 PWA 入口
├─ assets/
│  ├─ styles.css              全部样式（深浅色主题 + 表单 + 审核台）
│  ├─ app.js                  浏览、筛选、收藏、详情、抽卡、修改表单、新增角色、审核台、PWA 安装
│  ├─ review-core.js          投稿校验 / 解析 / diff / 应用修改 / 新增角色（浏览器与 Node 共用）
│  ├─ icon.svg / icon-192.png / icon-512.png
├─ manifest.webmanifest       PWA 清单
├─ sw.js                      Service Worker（离线缓存）
├─ data/manifest.json         由脚本生成的索引（勿手改）
├─ characters/                角色设定源文件（每位一个 JSON）
├─ prompts/
│  ├─ styles.json             画风预设
│  ├─ negative.txt            全局负面提示词
│  └─ README.md               提示词规范
├─ images/                    立绘目录（基础装与 JK 制服立绘，其余等待社区按提示词补充）
├─ docs/                      README 用的截图与文档素材
├─ scripts/
│  ├─ build_manifest.mjs      校验 + 上限检查 + 拼装 + 生成清单
│  └─ test_review_core.mjs    投稿/审核/新增角色核心逻辑的 16 个断言测试
├─ templates/character.template.json
├─ .github/workflows/pages.yml 自动校验、回写 manifest 并部署到 GitHub Pages
├─ CONTRIBUTING.md / LICENSE / LICENSE-CONTENT.md
└─ package.json               仅提供 build / serve 快捷脚本，无依赖
```

## 发布到 GitHub Pages

1. 新建仓库并把本目录推送到 `main` 分支。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 之后每次推送都会自动运行 `node scripts/build_manifest.mjs` 并部署整站。
4. 把 `assets/app.js` 顶部的 `REPO_URL` 改成你自己的仓库地址。

## 免责声明

- 本项目是**非官方同人作品**，与 Anthropic、深度求索、字节跳动、月之暗面、OpenAI、Google 等厂商没有任何关联或授权。
- 角色均为原创设计的**成年人形象**，全年龄向；品牌名称仅作联想灵感。厂商标识使用各厂商官方 Logo，相关商标与 Logo 版权归各厂商所有，仅用于标明角色对应的厂商，不代表任何关联、赞助或授权。
- 仓库内立绘均为 AI 生成的同人立绘，仅用于同人展示；如相关权利方有异议，请提 Issue，我们会尽快处理。

## 许可

- 代码（`assets/`、`scripts/`、`sw.js`、`index.html` 等）：[MIT](./LICENSE)
- 角色设定、提示词与立绘（`characters/`、`prompts/`、`images/`、`data/`）：[CC BY-NC-SA 4.0](./LICENSE-CONTENT.md)