#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');

// Fixed package documents only. No application code, network, database or shell.
const root = join(__dirname, '..');
const { version } = require('../package.json');
const files = ['README.md', 'docs/API.md', 'docs/DEPLOYMENT.md', 'docs/ARCHITECTURE.md',
  'MIGRATION.md', 'SECURITY.md', 'CUSTOMIZATION.md', 'docs/ACCOUNT_TOOLS.md', 'docs/STRONG_AUTH.md', 'docs/TYPES.md'];
const server = new McpServer({ name: 'dimsee-docs', version });
const sections = [];
for (const file of files) {
  const uri = 'dimsee://docs/' + file;
  const text = readFileSync(join(root, file), 'utf8');
  server.registerResource(file, uri, { mimeType: 'text/markdown' }, async () => ({
    contents: [{ uri, mimeType: 'text/markdown', text }]
  }));
  for (const part of text.split(/\n(?=##? )/)) sections.push({ file, part });
}

server.registerTool('search_docs', {
  description: 'Find relevant sections of the installed Dimsee package documentation.',
  inputSchema: { query: z.string().trim().min(1).max(150) },
  annotations: { readOnlyHint: true, openWorldHint: false }
}, async ({ query }) => {
  const terms = [...new Set(query.toLowerCase().split(/\s+/))];
  const matches = sections.map(({ file, part }) => {
    const lower = part.toLowerCase();
    const score = terms.filter(term => lower.includes(term)).length;
    return { file, part, score };
  }).filter(m => m.score).sort((a, b) => b.score - a.score).slice(0, 5);
  return { content: [{ type: 'text', text: matches.map(m => m.file + '\n' + m.part.slice(0, 3000)).join('\n\n') || 'No matching sections.' }] };
});

server.connect(new StdioServerTransport()).catch(() => {
  console.error('Failed to start Dimsee documentation server.');
  process.exitCode = 1;
});
