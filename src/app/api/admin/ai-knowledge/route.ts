import { NextResponse } from 'next/server';
import path from 'path';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';

export const dynamic = 'force-dynamic';

const MAX_FILES_PER_UPLOAD = 50;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

function sanitizeFileName(rawName: string): string {
   const decoded = (() => {
      try { return decodeURIComponent(rawName); } catch { return rawName; }
   })();
   const base = path.basename(decoded.replace(/\\/g, '/'));
   const cleaned = base.replace(/[^\w.\- ()À-ÿ]/g, '_').replace(/^\.+/, '').slice(0, 120);
   return cleaned || 'documento.txt';
}

/**
 * GET /api/admin/ai-knowledge
 * Returns all knowledge documents (without the full extracted text to keep payload small)
 */
export async function GET() {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }
   try {
      const docs = await prisma.aIKnowledgeDoc.findMany({
         select: {
            id: true,
            fileName: true,
            fileType: true,
            active: true,
            sizeBytes: true,
            createdAt: true,
            // Preview of extracted text (first 200 chars)
            extractedText: true,
         },
         orderBy: { createdAt: 'desc' },
      });

      // Return with text preview only
      return NextResponse.json(docs.map(d => ({
         ...d,
         textPreview: d.extractedText?.substring(0, 200) + (d.extractedText?.length > 200 ? '...' : ''),
         extractedText: undefined,
         charCount: d.extractedText?.length ?? 0,
      })));
   } catch (e) {
      console.error('GET /api/admin/ai-knowledge error:', e);
      return NextResponse.json({ error: 'Erro ao buscar documentos' }, { status: 500 });
   }
}

/**
 * POST /api/admin/ai-knowledge
 * Upload one or more files. Accepts multipart/form-data with field "files".
 * Extracts text from PDF/TXT, uses OpenAI vision for images.
 */
export async function POST(req: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }
   try {
      const formData = await req.formData();
      const files = formData.getAll('files') as File[];

      if (!files || files.length === 0) {
         return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
      }

      if (files.length > MAX_FILES_PER_UPLOAD) {
         return NextResponse.json({ error: `Máximo de ${MAX_FILES_PER_UPLOAD} arquivos por envio.` }, { status: 400 });
      }

      const results: { fileName: string; status: string; error?: string }[] = [];

      for (const file of files) {
         const safeName = sanitizeFileName(file.name);
         try {
            if (file.size > MAX_FILE_SIZE_BYTES) {
               results.push({ fileName: safeName, status: 'error', error: 'Arquivo muito grande (máximo 15MB)' });
               continue;
            }

            const fileType = getFileType(file.type, safeName);
            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            let extractedText = '';

            if (fileType === 'pdf') {
               extractedText = await extractPdfText(buffer);
            } else if (fileType === 'txt') {
               extractedText = buffer.toString('utf-8');
            } else if (fileType === 'image') {
               extractedText = await describeImageWithAI(buffer, file.type, safeName);
            } else {
               results.push({ fileName: safeName, status: 'error', error: 'Tipo de arquivo não suportado (use PDF, TXT, MD, CSV, PNG, JPG ou WEBP)' });
               continue;
            }

            if (!extractedText || extractedText.trim().length < 10) {
               results.push({ fileName: safeName, status: 'error', error: 'Não foi possível extrair texto do arquivo' });
               continue;
            }

            await prisma.aIKnowledgeDoc.create({
               data: {
                  fileName: safeName,
                  fileType,
                  extractedText: extractedText.trim(),
                  active: true,
                  sizeBytes: buffer.length,
               },
            });

            results.push({ fileName: safeName, status: 'success' });
         } catch (fileError: any) {
            console.error(`Error processing file ${safeName}:`, fileError);
            results.push({ fileName: safeName, status: 'error', error: fileError.message });
         }
      }

      return NextResponse.json({ results });
   } catch (e: any) {
      console.error('POST /api/admin/ai-knowledge error:', e);
      return NextResponse.json({ error: 'Erro ao processar arquivos' }, { status: 500 });
   }
}

/**
 * PATCH /api/admin/ai-knowledge
 * Toggle active status of a document
 */
export async function PATCH(req: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }
   try {
      const { id, active } = await req.json();
      const doc = await prisma.aIKnowledgeDoc.update({
         where: { id },
         data: { active },
         select: { id: true, active: true },
      });
      return NextResponse.json(doc);
   } catch (e) {
      return NextResponse.json({ error: 'Erro ao atualizar documento' }, { status: 500 });
   }
}

/**
 * DELETE /api/admin/ai-knowledge?id=xxx
 */
export async function DELETE(req: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }
   try {
      const { searchParams } = new URL(req.url);
      const id = searchParams.get('id');
      if (!id) return NextResponse.json({ error: 'id obrigatório' }, { status: 400 });
      await prisma.aIKnowledgeDoc.delete({ where: { id } });
      return NextResponse.json({ success: true });
   } catch (e) {
      return NextResponse.json({ error: 'Erro ao excluir documento' }, { status: 500 });
   }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getFileType(mimeType: string, fileName: string): 'pdf' | 'txt' | 'image' | 'unknown' {
   const lowerName = fileName.toLowerCase();
   const lowerMime = (mimeType || '').toLowerCase();
   if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
   if (
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.csv') ||
      ((lowerMime === 'text/plain' || lowerMime === 'text/markdown' || lowerMime === 'text/csv') &&
         !lowerName.endsWith('.xml') &&
         !lowerName.endsWith('.html') &&
         !lowerName.endsWith('.htm') &&
         !lowerName.endsWith('.svg'))
   ) {
      return 'txt';
   }
   if (lowerMime === 'image/png' || lowerMime === 'image/jpeg' || lowerMime === 'image/jpg' || lowerMime === 'image/webp') {
      return 'image';
   }
   return 'unknown';
}

async function extractPdfText(buffer: Buffer): Promise<string> {
   // Dynamic import to avoid issues with pdf-parse and Next.js edge runtime
   const pdfModule: any = await import('pdf-parse');
   const pdfParse = pdfModule.default || pdfModule;
   const data = await pdfParse(buffer);
   return data.text;
}

async function describeImageWithAI(buffer: Buffer, mimeType: string, fileName: string): Promise<string> {
   const base64 = buffer.toString('base64');
   const apiKey = process.env.OPENAI_API_KEY;
   if (!apiKey) return `[Imagem: ${fileName}] — Sem chave OpenAI para análise.`;

   const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
         'Authorization': `Bearer ${apiKey}`,
         'Content-Type': 'application/json',
      },
      body: JSON.stringify({
         model: 'gpt-4o-mini',
         messages: [
            {
               role: 'user',
               content: [
                  {
                     type: 'text',
                     text: `Você é um assistente que extrai informações de imagens para uma base de conhecimento de suporte ao cliente da Europcar Brasil (locadora de veículos). Descreva detalhadamente o conteúdo desta imagem, incluindo textos, tabelas, números, políticas, condições, mapas de lojas ou qualquer informação relevante para atendimento ao cliente. Seja completo e detalhado. Nome do arquivo: ${fileName}`,
                  },
                  {
                     type: 'image_url',
                     image_url: {
                        url: `data:${mimeType};base64,${base64}`,
                        detail: 'high',
                     },
                  },
               ],
            },
         ],
         max_tokens: 2000,
      }),
   });

   if (!response.ok) {
      throw new Error(`OpenAI Vision API error: ${response.statusText}`);
   }

   const data = await response.json();
   return `[Imagem: ${fileName}]\n${data.choices?.[0]?.message?.content ?? ''}`;
}
