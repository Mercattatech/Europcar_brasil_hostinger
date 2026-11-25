import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import bcrypt from "bcryptjs";
import { authOptions } from "@/lib/authOptions";
import prisma from "@/lib/prisma";
import { requireStepUp2FA } from "@/lib/security/twoFactor";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email || !(session as any)?.mfaVerified) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: session.user.email.trim().toLowerCase(), mode: "insensitive" } },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        city: true,
        cpf: true,
        role: true,
        status: true,
      },
    });

    if (!user || user.status === "BLOCKED") {
      return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    }

    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const stepUpErr = await requireStepUp2FA(req, 'PROFILE_CHANGE', 'Alteração de dados/senha do perfil');
    if (stepUpErr) return stepUpErr;

    const session = await getServerSession(authOptions);
    if (!session?.user?.email || !(session as any)?.mfaVerified) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: session.user.email.trim().toLowerCase(), mode: "insensitive" } },
      select: { id: true, email: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    }

    const body = await req.json();
    const { name, phone, city, cpf, password } = body;

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone;
    if (city !== undefined) updateData.city = city;
    if (cpf !== undefined) updateData.cpf = cpf;

    if (password) {
      const salt = await bcrypt.genSalt(10);
      updateData.password = await bcrypt.hash(password, salt);
    }

    const updatedUser = await prisma.user.update({
      where: { id: existing.id },
      data: updateData,
    });

    if (updatedUser.email) {
      import('@/lib/emailService').then(({ sendTransactionalEmail }) => {
        sendTransactionalEmail(updatedUser.email!, 'ATUALIZA_DADOS', {
          NOME: updatedUser.name || '',
        }).catch(console.error);
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Profile update error:", error);
    return NextResponse.json({ error: "Erro interno ao atualizar perfil" }, { status: 500 });
  }
}
