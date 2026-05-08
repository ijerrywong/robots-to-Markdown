#!/usr/bin/env node
/**
 * fetch-url.js — Playwright + Safari 自动化抓取反爬网页
 *
 * 用法:
 *   node scripts/fetch-url.js <url> [options]
 *
 * 选项:
 *   --cache-dir <path>  缓存目录 (默认: ./clippings)
 *   --timeout <ms>      页面加载超时 (默认: 45000)
 *   --headless          无头模式 (默认 false)
 *   --dry-run           只预览不保存
 *
 * 退出码:
 *   0  成功
 *   1  参数错误
 *   2  浏览器/自动化错误
 *   3  反爬拦截 (可回退手动流程)
 *   4  内容提取失败
 *   5  文件写入错误
 */

const { webkit } = require('playwright');
const TurndownService = require('turndown');
const path = require('path');
const fs = require('fs');

// ============================================================
// 反爬检测信号
// ============================================================

const ANTI_SCRAPING_PATTERNS = [
  // 中文常见
  { type: 'text', pattern: /环境异常/i },
  { type: 'text', pattern: /访问验证/i },
  { type: 'text', pattern: /请在微信客户端打开/i },
  { type: 'text', pattern: /请完成安全验证/i },
  { type: 'text', pattern: /您的请求有异常/i },
  { type: 'text', pattern: /安全验证/i },
  { type: 'text', pattern: /请求过于频繁/i },
  { type: 'text', pattern: /请滑动验证/i },
  { type: 'text', pattern: /请输入验证码/i },
  { type: 'text', pattern: /您被禁止访问/i },
  // 英文常见
  { type: 'text', pattern: /verify you are (a )?human/i },
  { type: 'text', pattern: /please verify/i },
  { type: 'text', pattern: /access denied/i },
  { type: 'text', pattern: /are you a human/i },
  { type: 'text', pattern: /enable javascript/i },
  { type: 'text', pattern: /requires javascript/i },
  { type: 'text', pattern: /just a moment/i },
  { type: 'text', pattern: /checking your browser/i },
  { type: 'text', pattern: /cf-ray/i }, // Cloudflare
  // DOM 信号 (验证码/挑战)
  { type: 'dom', selector: '#captcha, .captcha, .verification, .g-recaptcha, .cf-turnstile, .h-captcha' },
];

// ============================================================
// 工具函数
// ============================================================

function slugify(text) {
  if (!text) return 'untitled';
  return text
    .replace(/[^\w\s\u4e00-\u9fff-]/g, '')
    .replace(/[\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .substring(0, 80) || 'untitled';
}

function getDomainPrefix(urlStr) {
  try {
    const hostname = new URL(urlStr).hostname;
    if (hostname.includes('mp.weixin.qq.com')) return 'wechat';
    return hostname.replace(/\./g, '-');
  } catch {
    return 'unknown';
  }
}

function buildFilename(urlStr, title) {
  const prefix = getDomainPrefix(urlStr);
  const date = new Date().toISOString().split('T')[0];
  return `${prefix}-${date}-${slugify(title)}.md`;
}

function getSourceTag(urlStr) {
  try {
    const hostname = new URL(urlStr).hostname;
    if (hostname.includes('mp.weixin.qq.com')) return 'wechat';
    if (hostname.includes('zhihu')) return 'zhihu';
    if (hostname.includes('juejin')) return 'juejin';
    if (hostname.includes('csdn')) return 'csdn';
    if (hostname.includes('zhuanlan')) return 'zhuanlan';
    return hostname.replace(/^www\./, '').split('.')[0];
  } catch {
    return 'unknown';
  }
}

function buildFrontmatter(meta) {
  const fields = {
    source: meta.source || 'web',
    title: meta.title || '',
    url: meta.url || '',
    fetched_at: new Date().toISOString().split('T')[0],
  };
  if (meta.author) fields.author = meta.author;

  let yaml = '---\n';
  for (const [k, v] of Object.entries(fields)) {
    yaml += `${k}: ${v.includes('\n') ? '|\n  ' + v.replace(/\n/g, '\n  ') : v}\n`;
  }
  yaml += '---\n\n';
  return yaml;
}

// ============================================================
// 反爬检测逻辑
// ============================================================

async function detectAntiScraping(page) {
  const bodyText = await page.evaluate(() => document.body?.innerText?.trim() || '');
  const html = await page.content();

  // 文本匹配
  for (const { type, pattern } of ANTI_SCRAPING_PATTERNS) {
    if (type !== 'text') continue;
    if (pattern.test(bodyText) || pattern.test(html)) {
      const match = bodyText.match(pattern) || html.match(pattern);
      return { blocked: true, reason: `检测到反爬: "${match ? match[0] : pattern.source}"` };
    }
  }

  // DOM 匹配
  for (const { type, selector } of ANTI_SCRAPING_PATTERNS) {
    if (type !== 'dom') continue;
    const elCount = await page.evaluate((sel) => document.querySelectorAll(sel).length, selector);
    if (elCount > 0) {
      return { blocked: true, reason: `检测到验证/挑战元素: ${selector}` };
    }
  }

  // 内容长度检测 (太短可能被拦截, 但排除正常短页面)
  const contentLength = bodyText.length;
  const hasHtmlStructure = await page.evaluate(() => {
    return document.querySelector('html') &&
           document.head &&
           document.body &&
           document.title.length > 0;
  });
  if (contentLength < 100 && hasHtmlStructure) {
    // 有正常 HTML 结构但内容少, 可能是正常短页面, 不拦截
  } else if (contentLength < 100) {
    return { blocked: true, reason: `正文内容过短 (${contentLength} 字符), 可能被拦截` };
  }

  return { blocked: false };
}

// ============================================================
// 内容提取
// ============================================================

async function extractWeChatContent(page) {
  return await page.evaluate(() => {
    const titleEl = document.getElementById('activity-name');
    const authorEl = document.getElementById('js_name');
    const contentEl = document.getElementById('js_content');

    const title = titleEl?.textContent?.trim() || document.title;
    const author = authorEl?.textContent?.trim() || '';
    let contentHtml = contentEl?.innerHTML || '';

    // 移除微信特有的噪音元素
    if (contentHtml) {
      // 创建一个临时容器来操作
      const temp = document.createElement('div');
      temp.innerHTML = contentHtml;

      // 移除打赏、广告、推荐阅读等区域
      temp.querySelectorAll('[style*="display:none"], [style*="display: none"]').forEach(el => el.remove());
      temp.querySelectorAll('.reward_area, .ad_area, .related_reading, .qrCode').forEach(el => el.remove());

      contentHtml = temp.innerHTML;
    }

    return { title, author, content: contentHtml };
  });
}

async function injectAndExtractReadability(page) {
  // 注入 Readability.js 到浏览器页面
  const readabilityPath = path.join(
    path.dirname(require.resolve('@mozilla/readability/package.json')),
    'Readability.js'
  );
  await page.addScriptTag({ path: readabilityPath });

  // 在浏览器中执行 Readability 提取
  const result = await page.evaluate(() => {
    const documentClone = document.cloneNode(true);
    const reader = new Readability(documentClone);
    const article = reader.parse();
    if (article) {
      return { title: article.title, content: article.content };
    }
    return null;
  });

  return result;
}

async function extractFallback(page) {
  return await page.evaluate(() => {
    return {
      title: document.title || '',
      content: `<pre>${document.body?.innerText || '无法提取内容'}</pre>`,
    };
  });
}

async function extractContent(page, urlStr) {
  const url = new URL(urlStr);
  const isWeChat = url.hostname.includes('mp.weixin.qq.com');

  let result = null;

  if (isWeChat) {
    // 先尝试微信专用提取
    result = await extractWeChatContent(page);
    if (!result.content || result.content.trim().length < 50) {
      // 微信专用提取失败, 降级到 Readability
      const readabilityResult = await injectAndExtractReadability(page);
      if (readabilityResult) result = readabilityResult;
    }
  } else {
    // 通用: Readability 提取
    result = await injectAndExtractReadability(page);
  }

  // 兜底: 纯文本提取
  if (!result || !result.content || result.content.trim().length < 20) {
    const fallback = await extractFallback(page);
    // 如果兜底内容也几乎没有, 返回 null
    if (fallback.content.replace(/<[^>]+>/g, '').trim().length < 20) {
      return null;
    }
    result = fallback;
  }

  return result;
}

// ============================================================
// Markdown 转换
// ============================================================

function createTurndownService() {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    bulletListMarker: '-',
    linkStyle: 'inlined',
    linkReferenceStyle: 'full',
  });

  // 保留图片
  turndown.addRule('images', {
    filter: 'img',
    replacement: (content, node) => {
      const alt = node.getAttribute('alt') || '';
      const src = node.getAttribute('src') || '';
      return src ? `![${alt}](${src})` : '';
    },
  });

  // 移除微信特定噪音
  turndown.addRule('wechatNoise', {
    filter: (node) => {
      if (node.nodeType === 1) {
        const el = node;
        const text = el.textContent || '';
        return (
          text.includes('扫码关注') ||
          text.includes('长按识别二维码') ||
          text.includes('点击阅读原文') ||
          text.includes('阅读原文')
        );
      }
      return false;
    },
    replacement: () => '',
  });

  return turndown;
}

// ============================================================
// 主流程
// ============================================================

async function parseArgs() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    printUsage();
    process.exit(1);
  }

  const url = args[0];
  const opts = {
    cacheDir: './clippings',
    timeout: 45000,
    headless: false,
    dryRun: false,
  };

  for (let i = 1; i < args.length; i++) {
    switch (args[i]) {
      case '--cache-dir':
        opts.cacheDir = args[++i];
        break;
      case '--timeout':
        opts.timeout = parseInt(args[++i], 10) || 45000;
        break;
      case '--headless':
        opts.headless = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
    }
  }

  return { url, opts };
}

function printUsage() {
  console.error(`用法: node scripts/fetch-url.js <url> [options]

选项:
  --cache-dir <path>  缓存目录 (默认: ./clippings)
  --timeout <ms>      页面加载超时 (默认: 45000)
  --headless          无头模式 (默认 false)
  --dry-run           只预览不保存

退出码:
  0  成功
  1  参数错误
  2  浏览器/自动化错误
  3  反爬拦截
  4  内容提取失败
  5  文件写入错误`);
}

function validateUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!['http:', 'https:'].includes(u.protocol)) {
      return { valid: false, reason: `不支持的协议: ${u.protocol}` };
    }
    return { valid: true };
  } catch (e) {
    return { valid: false, reason: `无效 URL: ${e.message}` };
  }
}

async function main() {
  const { url, opts } = await parseArgs();

  // 验证 URL
  const validation = validateUrl(url);
  if (!validation.valid) {
    console.error(`ERROR: ${validation.reason}`);
    process.exit(1);
  }

  // 解析缓存目录
  const cacheDir = path.resolve(opts.cacheDir);
  if (!fs.existsSync(cacheDir)) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
    } catch (e) {
      console.error(`ERROR: 无法创建缓存目录 ${cacheDir}: ${e.message}`);
      process.exit(5);
    }
  }

  let browser;
  let success = false;

  try {
    // 启动 WebKit (Safari 同款引擎)
    console.error(`启动 WebKit 浏览器...`);
    browser = await webkit.launch({
      headless: opts.headless,
      timeout: 15000,
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      userAgent: (
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
        'AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
        'Version/18.3 Safari/605.1.15'
      ),
    });

    const page = await context.newPage();
    console.error(`导航到: ${url}`);

    // 导航到 URL
    try {
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: opts.timeout,
      });
    } catch (navError) {
      // 超时或网络错误 — 仍然尝试提取内容
      console.error(`导航完成(可能有警告): ${navError.message}`);
    }

    // 等待页面稳定
    await page.waitForTimeout(2000);

    // 反爬检测
    console.error(`检测反爬...`);
    const detection = await detectAntiScraping(page);
    if (detection.blocked) {
      console.error(`ERROR: ${detection.reason}`);
      process.exit(3);
    }

    // 内容提取
    console.error(`提取内容...`);
    const article = await extractContent(page, url);
    if (!article) {
      console.error(`ERROR: 无法从页面提取文章内容`);
      process.exit(4);
    }

    // 清理内容中的空行/多余空白
    article.title = article.title.trim();
    article.content = article.content.trim();

    // 构建 Markdown
    console.error(`转换 Markdown...`);
    const turndown = createTurndownService();
    const markdownBody = turndown.turndown(article.content);

    // 构建元数据
    const meta = {
      source: getSourceTag(url),
      title: article.title,
      url: url,
    };
    if (article.author) meta.author = article.author;

    const frontmatter = buildFrontmatter(meta);
    const fullContent = frontmatter + markdownBody;

    // 构建文件名
    const filename = buildFilename(url, article.title);
    const filePath = path.join(cacheDir, filename);

    if (opts.dryRun) {
      console.error(`\n=== Dry Run ===`);
      console.error(`URL: ${url}`);
      console.error(`标题: ${article.title}`);
      console.error(`作者: ${article.author || '(无)'}`);
      console.error(`文件名: ${filename}`);
      console.error(`内容长度: ${fullContent.length} 字符`);
      console.error(`Markdown 预览 (前 500 字符):\n`);
      console.error(fullContent.substring(0, 500));
      console.error(`\n=== 未保存 (dry-run) ===`);
      success = true;
    } else {
      // 写入文件
      try {
        fs.writeFileSync(filePath, fullContent, 'utf-8');
        console.error(`已保存: ${filePath}`);
        // 输出文件路径到 stdout — AI 捕获此路径
        console.log(filePath);
        success = true;
      } catch (writeError) {
        console.error(`ERROR: 无法写入文件 ${filePath}: ${writeError.message}`);
        process.exit(5);
      }
    }
  } catch (browserError) {
    console.error(`ERROR: 浏览器自动化失败: ${browserError.message}`);
    process.exit(2);
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {}
    }
    process.exit(success ? 0 : 1);
  }
}

main();
