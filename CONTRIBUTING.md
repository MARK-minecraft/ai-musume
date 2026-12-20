# 贡献指南

欢迎为图鉴添加新的 AI 娘、新的服装形象或新的画风！

## 添加一套新形象

1. 打开对应角色的 `characters/<id>.json`，在 `variants` 里加一项：

   ```json
   {
     "id": "dress",
     "name": "晚礼服",
     "tags": ["特别装", "礼服"],
     "prompt": "穿着……，手持……",
     "image": "images/claude-dress.webp",
     "imageMeta": { "model": "seedream-5.5", "method": "以基础装为参考图生图" }
   }
   ```

   - `id` 用小写字母/数字/连字符，角色内唯一；`tags[0]` 决定它归到哪个形象分类（日常 / JK / 特别装）。
   - `prompt` 只写服装、道具、动作，**不要重复发型、瞳色等身份信息**，这些已经在 `identity` 里。
   - 还没有图就把 `image` 设为 `null`，图鉴会显示占位卡片并保留提示词。

2. 准备立绘：
   - 比例 3:4，推荐 768×1024，WebP，单张尽量 ≤ 200KB。
   - 文件名固定为 `images/<角色id>-<形象id>.webp`。
   - 优先用该角色的基础装立绘作为参考图做图生图，保持同一张脸和发型。
   - 16 岁以下、幼态化、性感化、暴露、真人肖像、官方 Logo 一律不收。

3. 运行构建脚本，确认校验通过并更新清单：

   ```powershell
   node scripts/build_manifest.mjs
   ```

4. 提交 PR，说明使用了什么模型和生成方式。

## 添加一位新 AI 娘

**最省事的方式**：打开网站首页，点筛选栏的“＋ 新增角色”，填好设定、配色与初始形象后提交 GitHub Issue；仓库所有者在审核台点“通过并发布”即可自动生成 `characters/<id>.json` 并上线（默认形象 id 为 `default`，`order` 为 `999`）。站内表单暂不支持上传立绘，上线后可以按提示词生成再提 PR 补图。

也可以手动复制 `templates/character.template.json` 为 `characters/<id>.json`，按模板填写：

| 字段 | 说明 |
| --- | --- |
| `id` | 小写英文标识，与文件名一致 |
| `name` / `alias` | 角色名 / 别名或昵称 |
| `vendor` / `product` | 厂商与产品名，用于筛选和标注 |
| `accent` | 主色，6 位十六进制，用于卡片占位与详情配色 |
| `tagline` / `personality` | 一句话印象 / 性格设定 |
| `palette` | 3 个左右的品牌灵感色 |
| `identity` | **外貌锚点**：性别与年龄感（必须成年人）、发型发色、瞳色、发饰、气质；不写衣服 |
| `style` | 引用 `prompts/styles.json` 里的画风 id |
| `variants` | 至少一套形象，建议先做 `default`（基础装） |

然后至少生成一张 `default` 立绘，运行 `node scripts/build_manifest.mjs`，确保没有报错和警告后再提 PR。

## 添加画风 / 修改负面词

- 画风：编辑 `prompts/styles.json`，新增一个 id → `{ name, prompt }`。
- 负面提示词：编辑 `prompts/negative.txt`（单行，逗号分隔）。
- 改完都要重新运行 `node scripts/build_manifest.mjs`。

## 命名与风格约定

- 角色设计保持清爽、全年龄向，突出“性格 + 配色 + 一个小道具”的记忆点（比如豆包娘的豆沙包、DeepSeek 娘的小鲸鱼发夹）。
- 形象名用中文简称：基础装、JK 制服、职场西装、月夜礼服……
- 提交前请自测 `python -m http.server 5173` 打开页面，确认新卡片能正常显示、筛选和复制提示词。

## 不接受的内容

- 任何涉及未成年人的性化或暧昧内容；
- 真人肖像、恶搞政治人物、引战或贬损任何厂商的内容；
- 直接复制官方 Logo、官方立绘或他人作品；
- 无意义的批量水图。