# universal-clipper

让 Claude Code 和 Claude Desktop 能通过真实浏览器读取受反爬限制的网页内容（微信公众号、知乎、掘金、CSDN 等）。

## 问题背景

大量网站对非浏览器 HTTP 请求有反爬限制（验证页、白屏、HTTP 拦截等），AI 工具直接 WebFetch 经常拿不到内容。直接突破反爬既不合适也不稳定。

## 解决思路

**真实浏览器自动化中转**：

```
用户给出链接
    ↓
AI 尝试 WebFetch
    ├── 成功 → 直接处理
    └── 失败（反爬检测）
          ↓
    ┌── Claude Code ──── Skill 引导 AI 调用脚本
    ┤
    └── Claude Desktop ─ MCP 服务器暴露 fetch_url 工具
          ↓
    node scripts/fetch-url.js <url>
          ↓
    Playwright + WebKit 启动真实浏览器
      ├── 绕过反爬打开页面
      ├── Readability 提取正文
      ├── Turndown 转为 Markdown
      └── 缓存到 clippings/
          ↓
    AI 读取本地 Markdown 文件 → 完成用户需求
```

## 快速开始

```bash
# 1. 安装依赖
npm install
npx playwright install webkit

# 2. 测试脚本
node scripts/fetch-url.js https://example.com --dry-run

# 3. 安装 Claude Code Skill（可选）
mkdir -p ~/.claude/skills/universal-clipper
cp skill/universal-clipper.md ~/.claude/skills/universal-clipper/SKILL.md
```

### Claude Desktop 配置

在 `~/Library/Application Support/Claude/claude_desktop_config.json` 中添加：

```json
{
  "mcpServers": {
    "universal-clipper": {
      "command": "node",
      "args": ["/absolute/path/to/scripts/mcp-server.mjs"]
    }
  }
}
```

重启 Desktop 后可用"帮我抓这个链接"等自然语言触发。

## 项目结构

```
universal-clipper/
├── scripts/
│   ├── fetch-url.js         # 核心: 浏览器自动化 + 内容提取 + Markdown 转换
│   └── mcp-server.mjs       # MCP 服务器（供 Claude Desktop 调用）
├── skill/
│   └── universal-clipper.md # Claude Code Skill 定义
├── clippings/               # 缓存目录（gitignored）
├── package.json
└── README.md
```

## 技术约定

| 项 | 值 |
|---|---|
| 依赖安装 | `npm install && npx playwright install webkit` |
| 缓存目录 | `clippings/` |
| 文件命名 | `{来源}-YYYY-MM-DD-{标题}.md`（微信: `wechat-...`） |
| Frontmatter | `source` / `title` / `url` / `fetched_at` |

## ⚠️ 免责声明

1. 本脚本仅供个人学习、研究浏览器自动化和内容提取技术使用。
2. 请勿用于批量抓取、分布式采集或任何违反目标网站服务条款的行为。
3. 使用本脚本抓取微信公众号文章可能违反《微信公众平台运营规范》，请自行承担风险。
4. 作者不鼓励任何破坏网站正常运营的行为，建议优先通过官方渠道获取内容。
