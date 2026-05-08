---
name: universal-clipper
description: >
  当用户提供被反爬限制的网页链接（微信公众号/知乎/掘金/CSDN/等），或者
  WebFetch 返回空内容/验证页/错误时，使用本项目脚本通过真实浏览器抓取。
  触发条件: mp.weixin.qq.com 链接, 或 WebFetch 结果含有"环境异常""访问验证"
  "请在微信客户端打开""Access Denied""请完成安全验证"等反爬关键词。
---

# Universal Clipper — 反爬网页自动抓取

通过 Playwright + WebKit（Safari 同款引擎）启动真实浏览器，绕过反爬限制，
将文章内容提取为 Markdown 并缓存到本地，再用 Read 工具读取。

## 核心约定

- **项目路径**: `/Users/jerry/Projects/wechat-to-obsidian/`
- **脚本路径**: `/Users/jerry/Projects/wechat-to-obsidian/scripts/fetch-url.js`
- **缓存目录**: `/Users/jerry/Projects/wechat-to-obsidian/clippings/`
- **文件命名**: `{prefix}-YYYY-MM-DD-{title}.md`
  - 微信文章: `wechat-YYYY-MM-DD-标题.md`
  - 其他网站: `{域名-化}-YYYY-MM-DD-标题.md`
- **缓存文件不长期保留**，当前对话用完即弃

## 执行流程

### 场景 A: 用户给出链接

1. **先尝试 WebFetch**
   - 反爬不是 100% 触发，先试一次，成功就直接进入处理
   - 用 WebFetch 工具，prompt 写"提取文章正文和标题"

2. **判断 fetch 是否成功**
   失败信号（任一即可判定为反爬）：
   - 返回内容含"环境异常"、"访问验证"、"请在微信客户端打开"等关键词
   - 返回 HTML 但正文区域为空或极短（< 200 字）
   - HTTP 错误码或超时
   - Cloudflare 验证页、CAPTCHA 等

3. **失败时调用自动化脚本**
   ```bash
   node /Users/jerry/Projects/wechat-to-obsidian/scripts/fetch-url.js "<url>" --cache-dir /Users/jerry/Projects/wechat-to-obsidian/clippings
   ```
   - 脚本使用真实浏览器打开链接，绕过反爬
   - 成功时脚本输出文件路径到 stdout，AI 捕获后用 Read 工具读取
   - 脚本失败时输出 ERROR 信息到 stderr，AI 根据错误原因引导用户
   - ⚠️ 必须始终使用 `--cache-dir` 指定绝对路径，这样在任何工作目录下都能用

4. **脚本成功 → 读取文件**
   - 捕获脚本 stdout 中的文件路径
   - 用 Read 工具读取 Markdown 文件
   - 解析 frontmatter（source / title / url / fetched_at）
   - 进入用户原本要做的任务（总结/翻译/提取要点等）

5. **脚本失败 → 引导用户手动操作**
   - 如果是"反爬拦截"（exit 3），告诉用户手动在浏览器打开链接
   - 如果是"提取失败"（exit 4），尝试用 WebFetch 或提示用户
   - 如果是其他错误，引导用户检查依赖安装

6. **清理**
   - 缓存文件仅供当前任务使用
   - 任务完成后不要要求用户保留

### 场景 B: 用户提到"之前抓过的那篇"

按文件名/日期在缓存目录搜索：

```bash
ls /Users/jerry/Projects/wechat-to-obsidian/clippings/ | grep "关键词"
# 或按日期范围
ls /Users/jerry/Projects/wechat-to-obsidian/clippings/wechat-2026-05-*.md
```

### 场景 C: 用户要批量处理多篇

1. 列缓存目录拿到所有 md 文件
2. 逐个读取（注意 token 预算）
3. 按用户意图聚合处理

## 注意事项

1. **不要每次都问"能不能抓"**：WebFetch 失败时直接调用脚本，不要反复问用户是否要换方案
2. **缓存路径不需要每次问**：路径是固定的，不要让用户每次提供
3. **找文件优先用列目录**：用户说"刚抓的那篇"时，自己 `ls` 找最新的
4. **失败时给具体指引**：如果脚本返回 ERROR，在引导中直接引用错误原因
5. **不要尝试用 curl/wget 等其他方式绕过反爬**
6. **不要把读到的内容存到别处**（用户的知识管理是用户的事，只在当前对话里使用）
7. **如果 clippings 目录不存在或为空**，先确认脚本是否已安装（检查项目路径）

## 工具调用偏好

| 操作 | 工具 |
|---|---|
| 试抓链接 | WebFetch |
| 调用自动化脚本 | Bash (`node /Users/jerry/Projects/wechat-to-obsidian/scripts/fetch-url.js` ...) |
| 列缓存目录 | Bash (`ls -t /Users/jerry/Projects/wechat-to-obsidian/clippings/`) |
| 找最新文件 | Bash (`ls -t /Users/jerry/Projects/wechat-to-obsidian/clippings/*.md \| head -1`) |
| 按关键词搜文件名 | Bash (`ls /Users/jerry/Projects/wechat-to-obsidian/clippings/ \| grep`) |
| 读取 md 文件 | Read |
| 在多个文件里搜内容 | Grep |
