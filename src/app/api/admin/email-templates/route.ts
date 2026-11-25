import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { requireStepUp2FA } from '@/lib/security/twoFactor';



export async function GET() {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const templatesBlock = await prisma.contentBlock.findUnique({ where: { key: 'EMAIL_TEMPLATES' } });
    const triggersBlock = await prisma.contentBlock.findUnique({ where: { key: 'EMAIL_TRIGGERS' } });
    
    const templates = templatesBlock?.value_ptBR ? JSON.parse(templatesBlock.value_ptBR) : [];
    const triggers = triggersBlock?.value_ptBR ? JSON.parse(triggersBlock.value_ptBR) : {};

    return NextResponse.json({ templates, triggers });
  } catch (error) {
    return NextResponse.json({ error: 'Erro ao buscar templates' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const stepUpErr = await requireStepUp2FA(request, 'EMAIL_CONFIG', 'Atualização de templates/gatilhos de e-mail');
  if (stepUpErr) return stepUpErr;

  try {
    const body = await request.json();
    const { templates, triggers } = body;

    if (templates) {
      const sanitized = Array.isArray(templates)
        ? templates.map((t: any) => ({
            ...t,
            subject: typeof t.subject === 'string' ? t.subject.replace(/Sua\s+foi\s+reserva/gi, 'Sua reserva foi') : t.subject,
          }))
        : templates;
      await prisma.contentBlock.upsert({
        where: { key: 'EMAIL_TEMPLATES' },
        update: { value_ptBR: JSON.stringify(sanitized) },
        create: { key: 'EMAIL_TEMPLATES', value_ptBR: JSON.stringify(sanitized) }
      });
    }

    if (triggers) {
      await prisma.contentBlock.upsert({
        where: { key: 'EMAIL_TRIGGERS' },
        update: { value_ptBR: JSON.stringify(triggers) },
        create: { key: 'EMAIL_TRIGGERS', value_ptBR: JSON.stringify(triggers) }
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Erro ao salvar configurações' }, { status: 500 });
  }
}
