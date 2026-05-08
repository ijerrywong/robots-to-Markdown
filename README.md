# universal-clipper

让 Claude Code 和 Claude Desktop 能读取反爬限制的网页（微信公众号、知乎、掘金、CSDN 等）。

## 原理

AI 的 WebFetch 工具无法读取有反爬限制的网页。本方案通过 **Skill + 脚本** 模式解决：

```
用户给出链接
    ↓
AI 先尝试 WebFetch
    ├── 成功 → 直接处理
    ↓
    失败（反爬检测）
    ↓
Skill 派单 → node scripts/fetch-url.js <url>
    ↓
Playwright + WebKit 启动真实浏览器
    ├── 绕过反爬打开页面
    ├── Readability 提取正文
    ├── Turndown 转为 Markdown
    └── 缓存到 clippings/
    ↓
AI 读取本地 Markdown 文件 → 完成用户需求
```

这条链路的好处：

- **合规**: 抓取发生在真实浏览器环境，不是爬虫
- **通用**: 不限于微信，任何反爬网站都能处理
- **自动化**: 无需用户手动操作，全程 AI 自主完成
- **轻量**: 不依赖 Obsidian，纯项目本地缓存

## 快速开始

```bash
# 1. 安装依赖
npm install
npx playwright install webkit

# 2. 测试脚本
node scripts/fetch-url.js https://example.com --dry-run

# 3. 安装 Skill
mkdir -p ~/.claude/skills/universal-clipper
cp skill/universal-clipper.md ~/.claude/skills/universal-clipper/SKILL.md
```

配置完成后，在 Claude Code 中扔一个反爬链接即可自动抓取。  
Claude Desktop 需额外配置 MCP 服务器（见 SETUP.md）。

## 项目结构

```
universal-clipper/
├── scripts/
│   ├── fetch-url.js         # 核心: 浏览器自动化 + 内容提取 + Markdown 转换
│   └── mcp-server.mjs       # MCP 服务器 (供 Claude Desktop 调用)
├── skill/
│   └── universal-clipper.md # Claude Code Skill 定义
├── clippings/               # 缓存目录 (gitignored)
├── package.json
└── README.md
```

## 技术栈

- **Playwright** (WebKit) — 浏览器自动化
- **@mozilla/readability** — 文章正文提取
- **Turndown** — HTML 转 Markdown

## 文件命名

| 来源 | 格式 |
|---|---|
| 微信文章 | `wechat-YYYY-MM-DD-标题.md` |
| 知乎 | `zhuanlan-zhihu-com-YYYY-MM-DD-标题.md` |
| 其他 | `{域名-化}-YYYY-MM-DD-标题.md` |

## 退出码

| 码 | 含义 | AI 行为 |
|---|---|---|
| 0 | 成功 | 读取缓存文件 |
| 1 | 参数错误 | 提示用户正确的用法 |
| 2 | 浏览器错误 | 检查 Playwright 安装 |
| 3 | 反爬拦截 | 引导用户手动操作 |
| 4 | 提取失败 | 尝试其他方式获取 |
| 5 | 文件写入错误 | 检查磁盘权限 |
