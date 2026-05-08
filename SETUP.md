# SETUP — 安装指南

## 前置条件

- macOS
- Node.js >= 18（当前 v24.12.0）
- Claude Code 和/或 Claude Desktop

## 第一步：安装依赖

```bash
cd /Users/jerry/Projects/wechat-to-obsidian
npm install
npx playwright install webkit
```

`npx playwright install webkit` 会下载 WebKit 浏览器引擎约 75MB，只需执行一次。

## 第二步：测试脚本

```bash
# Dry-run 测试（不保存文件）
node scripts/fetch-url.js https://example.com --dry-run

# 实际抓取测试
node scripts/fetch-url.js https://example.com

# 查看缓存文件
cat clippings/example-com-2026-05-08-example-domain.md
```

## 第三步：安装 Skill 到 Claude Code

```bash
mkdir -p ~/.claude/skills/universal-clipper
cp skill/universal-clipper.md ~/.claude/skills/universal-clipper/SKILL.md
```

## 第四步（可选）：配置 Claude Desktop

如果使用 Claude Desktop，在 `claude_desktop_config.json` 中添加 MCP 服务器：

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

配置好后重启 Claude Desktop，即可在对话中抓取反爬链接。

## 第五步：验证

> 帮我读这篇文章：https://mp.weixin.qq.com/s/xxxxx

Claude Code 应该先尝试 WebFetch，检测到反爬后自动调用脚本抓取并读取内容。

如果自动抓取也失败，Claude 会引导你手动操作。

## 常见问题

**Q: 脚本报 "Executable doesn't exist"？**
A: 运行 `npx playwright install webkit` 重新安装 WebKit 浏览器。

**Q: 某些文章抓取不完整？**
A: Readability 提取算法对某些复杂布局的页面可能不完美，这是已知限制。可以告诉 AI 去浏览器打开后手动复制。

**Q: 缓存文件越来越多怎么办？**
A: 缓存文件不长期保留，可随时清空 `clippings/` 目录。

**Q: 可以抓任何网站吗？**
A: 需要真实浏览器访问的网站基本都可以，但如果网站要求登录后才能看全文，脚本会提示无法绕过登录墙。
