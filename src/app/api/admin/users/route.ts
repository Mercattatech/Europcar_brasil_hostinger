import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { checkAdmin } from '@/lib/checkAdmin';
import { isSellerRole, normalizeUserRole } from '@/lib/sellerCommission';
import { isOwnerAccountEmail, requireStepUp2FA } from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

const SAFE_USER_SELECT = {
   id: true,
   name: true,
   email: true,
   role: true,
   status: true,
   phone: true,
   city: true,
   cpf: true,
   commissionType: true,
   commissionValue: true,
   pixKey: true,
   sellerNotes: true,
   createdAt: true,
   updatedAt: true,
} as const;

export async function GET() {
   try {
      if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      const users = await prisma.user.findMany({ select: SAFE_USER_SELECT, orderBy: { createdAt: 'desc' } });
      return NextResponse.json(users);
   } catch {
      return NextResponse.json({ error: 'Erro ao buscar' }, { status: 500 });
   }
}

export async function POST(req: Request) {
   try {
      const stepUpErr = await requireStepUp2FA(req, 'USERS_WRITE', 'Criação de usuário no painel');
      if (stepUpErr) return stepUpErr;

      const body = await req.json();
      const { name, password, phone, cpf, commissionType, commissionValue, pixKey, sellerNotes } = body;
      const email = String(body.email || '').trim().toLowerCase();
      const role = normalizeUserRole(body.role);

      if (!email || !password) {
         return NextResponse.json({ error: 'E-mail e senha são obrigatórios' }, { status: 400 });
      }

      const exist = await prisma.user.findFirst({
         where: { email: { equals: email, mode: 'insensitive' } }
      });
      if (exist) {
         return NextResponse.json({ error: 'E-mail já cadastrado' }, { status: 400 });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const sellerFields = isSellerRole(role)
         ? {
              commissionType: commissionType === 'FIXED' ? 'FIXED' : 'PERCENTAGE',
              commissionValue: commissionValue !== undefined && commissionValue !== '' ? (Number(commissionValue) || 0) : 5,
              pixKey: pixKey || null,
              sellerNotes: sellerNotes || null,
           }
         : {};

      const user = await prisma.user.create({
         data: {
            name,
            email,
            password: hashedPassword,
            role,
            status: 'ACTIVE',
            ...(phone !== undefined ? { phone: phone || null } : {}),
            ...(cpf !== undefined ? { cpf: cpf || null } : {}),
            ...sellerFields,
         },
         select: SAFE_USER_SELECT,
      });

      return NextResponse.json(user);
   } catch (error: any) {
      console.error(error);
      return NextResponse.json({ error: 'Erro ao criar usuário' }, { status: 500 });
   }
}

export async function PUT(req: Request) {
   try {
      const stepUpErr = await requireStepUp2FA(req, 'USERS_WRITE', 'Atualização de usuário via PUT');
      if (stepUpErr) return stepUpErr;

      const { id, role, email, name } = await req.json();
      const target = await prisma.user.findUnique({ where: { id } });
      if (!target) return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });

      if (isOwnerAccountEmail(target.email)) {
         return NextResponse.json(
            { error: 'A conta proprietária principal é protegida contra alterações por esta rota.' },
            { status: 403 }
         );
      }

      const updateData: any = {};
      if (role !== undefined) updateData.role = normalizeUserRole(role);
      if (name !== undefined) updateData.name = name;
      if (email !== undefined) updateData.email = String(email).trim().toLowerCase();
      const updatedUser = await prisma.user.update({
         where: { id },
         data: updateData,
         select: SAFE_USER_SELECT,
      });
      return NextResponse.json(updatedUser);
   } catch {
      return NextResponse.json({ error: 'Erro ao atualizar usuário' }, { status: 500 });
   }
}
