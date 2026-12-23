const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const assert = require('node:assert/strict');

async function main() {
  const client = new Client({ name: 'dimsee-check', version: '1' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [require.resolve('./docs-mcp.cjs')]
    }));
    const { resources } = await client.listResources();
    assert.ok(resources.some(item => item.uri === 'dimsee://docs/docs/API.md'));
    const doc = await client.readResource({ uri: 'dimsee://docs/docs/API.md' });
    assert.match(doc.contents[0].text, /refresh-token/);
    const result = await client.callTool({ name: 'search_docs', arguments: { query: 'magic-link' } });
    assert.match(result.content[0].text, /magic-link/i);
    console.log('Dimsee MCP resources and search passed.');
  } finally { await client.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
