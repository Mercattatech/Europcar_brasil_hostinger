import { mcpGet, mcpOptions, mcpPost } from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

// MCP com token no cabeçalho: Authorization: Bearer ecmcp_...
function bearer(req: Request): string | null {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

export async function POST(req: Request) {
  return mcpPost(req, bearer(req));
}

export async function GET(req: Request) {
  return mcpGet(req, bearer(req));
}

export async function OPTIONS() {
  return mcpOptions();
}
