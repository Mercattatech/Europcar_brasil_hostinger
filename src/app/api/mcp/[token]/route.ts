import { mcpGet, mcpOptions, mcpPost } from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

// MCP por link: https://www.europcar.com.br/api/mcp/ecmcp_xxxxx (token individual de cada usuário)
export async function POST(req: Request, { params }: { params: { token: string } }) {
  return mcpPost(req, decodeURIComponent(params.token || ''));
}

export async function GET(req: Request, { params }: { params: { token: string } }) {
  return mcpGet(req, decodeURIComponent(params.token || ''));
}

export async function OPTIONS() {
  return mcpOptions();
}
