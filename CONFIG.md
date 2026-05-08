# CONFIG — 配置参考

## 项目路径

| 项 | 值 |
|---|---|
| 项目根目录 | `/Users/jerry/Projects/wechat-to-obsidian/` |
| 脚本路径 | `scripts/fetch-url.js` |
| 缓存目录 | `clippings/` |
| Skill 路径 | `skill/universal-clipper.md` |

## Skill 安装位置

```bash
~/.claude/skills/universal-clipper/SKILL.md
```

## 脚本选项

```bash
node scripts/fetch-url.js <url> [options]

--cache-dir <path>  缓存目录（默认: ./clippings）
--timeout <ms>      页面加载超时（默认: 45000）
--headless          无头模式（默认 false，有头更不易被检测）
--dry-run           只预览，不保存文件
```

### 退出码

| 码 | 含义 | 说明 |
|---|---|---|
| 0 | 成功 | stdout 输出文件路径 |
| 1 | 参数错误 | URL 无效或缺少参数 |
| 2 | 浏览器错误 | Playwright/WebKit 异常 |
| 3 | 反爬拦截 | 检测到反爬/验证/登录墙 |
| 4 | 提取失败 | 页面加载但提取不到文章 |
| 5 | 文件写入错误 | 磁盘权限或空间不足 |

## 输出文件格式

```markdown
---
source: wechat
title: 文章标题
url: https://mp.weixin.qq.com/s/...
fetched_at: 2026-05-08
---

# 文章标题

正文内容...
```

## 缓存目录结构

```
clippings/
├── wechat-2026-05-08-文章标题.md
├── zhuanlan-zhihu-com-2026-05-08-知乎文章.md
└── developer-mozilla-org-2026-05-08-title.md
```

## Claude Desktop 配置

在 `claude_desktop_config.json` 中添加 MCP 服务器：

```json
{
  "mcpServers": {
    "universal-clipper": {
      "command": "node",
      "args": ["/Users/jerry/Projects/wechat-to-obsidian/scripts/mcp-server.mjs"]
    }
  }
}
```

文件位置: `~/Library/Application Support/Claude/claude_desktop_config.json`

添加后重启 Claude Desktop，即可使用以下命令：
- "帮我抓一下这个链接: https://..."
- "列出缓存目录"
- "读一下刚才抓的那篇文章"

## MCP 服务器

MCP 服务器暴露三个工具供 Claude Desktop 调用：

| 工具 | 功能 |
|---|---|
| `fetch_url(url)` | 抓取反爬网页，返回 Markdown 内容 |
| `list_clippings()` | 列出缓存目录中的所有文件 |
| `read_clipping(name)` | 读取指定缓存文件内容 |

### 文本关键词（任一触发）

```
环境异常
访问验证
请在微信客户端打开
请完成安全验证
安全验证
请求过于频繁
请滑动验证
请输入验证码
verify you are human
please verify
access denied
are you a human
enable javascript
requires javascript
just a moment
checking your browser
cf-ray
```

### DOM 选择器

```
#captcha, .captcha, .verification
.g-recaptcha, .cf-turnstile, .h-captcha
```

### 内容长度

正文文本 < 100 字符且无正常 HTML 结构 → 判定为反爬。

## 提取优先级

1. **WeChat 专用**: `#js_content` + `#activity-name` + `#js_name`
2. **通用 Readability**: 注入 `@mozilla/readability` 自动提取
3. **兜底**: `document.body.innerText` + `document.title`

## 依赖版本

| 包 | 版本 |
|---|---|
| playwright | ^1.59.0 |
| @mozilla/readability | ^0.6.0 |
| turndown | ^7.2.4 |
| Node.js | v24.12.0 |
