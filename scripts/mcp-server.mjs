#!/usr/bin/env node
/**
 * universal-clipper MCP Server
 *
 * 供 Claude Desktop 调用的 MCP 服务器，暴露以下工具：
 *   - fetch_url(url)       → 抓取反爬网页，返回 Markdown 内容
 *   - list_clippings()     → 列出缓存目录中的文件
 *   - read_clipping(name)  → 读取指定缓存文件内容
 *
 * 配置方法见 claude_desktop_config.json。
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { execFileSync } from 'child_process';
import { readFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'fs';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const FETCH_SCRIPT = resolve(PROJECT_ROOT, 'scripts', 'fetch-url.js');
const CACHE_DIR = resolve(PROJECT_ROOT, 'clippings');

// ============================================================
// MCP Server
// ============================================================

const server = new Server(
  { name: 'universal-clipper', version: '2.0.0' },
  { capabilities: { tools: {} } }
);

// tools/list
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'fetch_url',
      description: '通过真实浏览器抓取被反爬限制的网页，返回 Markdown 内容。适用于微信公众号、知乎、掘金、CSDN 等任何被反爬的网页。',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: '需要抓取的网页 URL' },
        },
        required: ['url'],
      },
    },
    {
      name: 'list_clippings',
      description: '列出缓存目录中所有已抓取的文件，按修改时间倒序。',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'read_clipping',
      description: '读取指定缓存文件的内容。文件名可通过 list_clippings 获取。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '文件名（如 wechat-2026-05-08-标题.md）' },
        },
        required: ['name'],
      },
    },
  ],
}));

// tools/call
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  switch (name) {
    case 'fetch_url': {
      const url = args.url;

      if (!existsSync(CACHE_DIR)) {
        mkdirSync(CACHE_DIR, { recursive: true });
      }

      try {
        const stdout = execFileSync('node', [FETCH_SCRIPT, url, '--cache-dir', CACHE_DIR], {
          encoding: 'utf-8',
          timeout: 120000,
          maxBuffer: 10 * 1024 * 1024,
        });

        const lines = stdout.trim().split('\n');
        const filePath = lines[lines.length - 1].trim();

        if (!filePath || !existsSync(filePath)) {
          throw new Error(`文件未生成: ${filePath}`);
        }

        const content = readFileSync(filePath, 'utf-8');

        return {
          content: [{ type: 'text', text: content }],
        };
      } catch (err) {
        const stderr = err.stderr || err.message;
        return {
          content: [{ type: 'text', text: `抓取失败: ${String(stderr).substring(0, 1000)}` }],
          isError: true,
        };
      }
    }

    case 'list_clippings': {
      if (!existsSync(CACHE_DIR)) {
        return {
          content: [{ type: 'text', text: '(缓存目录为空)' }],
        };
      }

      const files = readdirSync(CACHE_DIR)
        .filter(f => f.endsWith('.md'))
        .map(f => {
          const fp = resolve(CACHE_DIR, f);
          const st = statSync(fp);
          return { name: f, mtime: st.mtime.toISOString(), size: st.size };
        })
        .sort((a, b) => b.mtime.localeCompare(a.mtime));

      if (files.length === 0) {
        return {
          content: [{ type: 'text', text: '(缓存目录为空)' }],
        };
      }

      const listing = files.map(f =>
        `  ${f.name}  (${new Date(f.mtime).toLocaleString('zh-CN')}, ${(f.size / 1024).toFixed(1)} KB)`
      ).join('\n');

      return {
        content: [{ type: 'text', text: `缓存文件 (${files.length} 个):\n${listing}` }],
      };
    }

    case 'read_clipping': {
      const filename = basename(args.name);
      const filePath = resolve(CACHE_DIR, filename);

      if (!existsSync(filePath)) {
        return {
          content: [{ type: 'text', text: `文件不存在: ${filename}\n用 list_clippings 查看可用文件。` }],
          isError: true,
        };
      }

      const content = readFileSync(filePath, 'utf-8');
      return {
        content: [{ type: 'text', text: content }],
      };
    }

    default:
      return {
        content: [{ type: 'text', text: `未知工具: ${name}` }],
        isError: true,
      };
  }
});

// ============================================================
// 启动
// ============================================================

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('universal-clipper MCP server running');
}

main().catch((err) => {
  console.error('MCP server fatal:', err);
  process.exit(1);
});
