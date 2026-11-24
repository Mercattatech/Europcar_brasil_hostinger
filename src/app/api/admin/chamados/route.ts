import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';

export async function GET(request: Request) {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const status   = searchParams.get('status');
    const priority = searchParams.get('priority');

    const where: any = {};
    if (status)   where.status   = status;
    if (priority) where.priority = priority;

    const tickets = await prisma.supportTicket.findMany({
      where,
      include: { createdBy: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ tickets });
  } catch (error) {
    console.error('Chamados GET error:', error);
    return NextResponse.json({ error: 'Erro ao carregar chamados' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { title, description, priority, tags, imageUrls, videoUrl } = await request.json();

    if (!title || !description) {
      return NextResponse.json({ error: 'Título e descrição são obrigatórios' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email: session.user.email } });
    if (!user) return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });

    const ticket = await prisma.supportTicket.create({
      data: {
        title,
        description,
        priority:   priority || 'NORMAL',
        tags:       JSON.stringify(tags || []),
        imageUrls:  JSON.stringify(imageUrls || []),
        videoUrl:   videoUrl || null,
        createdById: user.id,
      },
      include: { createdBy: { select: { name: true, email: true } } },
    });

    return NextResponse.json({ ticket });
  } catch (error) {
    console.error('Chamados POST error:', error);
    return NextResponse.json({ error: 'Erro ao criar chamado' }, { status: 500 });
  }
}
