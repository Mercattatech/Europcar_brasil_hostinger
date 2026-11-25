import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { authOptions } from '@/lib/authOptions';
import { isSellerRole, normalizeUserRole } from '@/lib/sellerCommission';
import { isOwnerAccountEmail, requireStepUp2FA } from '@/lib/security/twoFactor';

export const dynamic = 'force-dynamic';

// PATCH /api/admin/users/[id] - Update user (role, seller commission fields, status, password, name, email)
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
   const stepUpErr = await requireStepUp2FA(req, 'USERS_WRITE', `Edição de usuário ID ${params.id}`);
   if (stepUpErr) return stepUpErr;

   try {
      const session = await getServerSession(authOptions);
      const actorEmail = (session?.user?.email || '').trim().toLowerCase();
      const body = await req.json();
      const updateData: any = {};

      const currentUser = await prisma.user.findUnique({
         where: { id: params.id }
      });

      if (!currentUser) {
         return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
      }

      // Trava imutável da conta proprietária principal (grupomercatta@gmail.com)
      if (isOwnerAccountEmail(currentUser.email)) {
         if (!isOwnerAccountEmail(actorEmail)) {
            return NextResponse.json(
               { error: 'Apenas o próprio titular da conta proprietária pode editá-la.' },
               { status: 403 }
            );
         }
         if (body.status === 'BLOCKED') {
            return NextResponse.json(
               { error: 'A conta proprietária principal não pode ser bloqueada.' },
               { status: 403 }
            );
         }
         if (body.role !== undefined && normalizeUserRole(body.role) !== 'ADMIN' && normalizeUserRole(body.role) !== 'VENDEDOR_ADMIN') {
            return NextResponse.json(
               { error: 'A conta proprietária principal não pode ter permissão de Admin removida.' },
               { status: 403 }
            );
         }
         if (body.email !== undefined && String(body.email).trim().toLowerCase() !== currentUser.email?.trim().toLowerCase()) {
            return NextResponse.json(
               { error: 'O e-mail da conta proprietária principal é protegido e não pode ser alterado pelo painel.' },
               { status: 403 }
            );
         }
      }

      if (body.role !== undefined) {
         const nextRole = normalizeUserRole(body.role);
         updateData.role = nextRole;
         if (isSellerRole(nextRole) && !currentUser.commissionType && body.commissionType === undefined) {
            updateData.commissionType = 'PERCENTAGE';
         }
         if (isSellerRole(nextRole) && currentUser.commissionValue == null && body.commissionValue === undefined) {
            updateData.commissionValue = 0;
         }
      }
      if (body.status !== undefined) updateData.status = body.status;
      if (body.name !== undefined) updateData.name = body.name;
      if (body.phone !== undefined) updateData.phone = body.phone || null;
      if (body.cpf !== undefined) updateData.cpf = body.cpf || null;
      if (body.pixKey !== undefined) updateData.pixKey = body.pixKey || null;
      if (body.sellerNotes !== undefined) updateData.sellerNotes = body.sellerNotes || null;
      if (body.commissionType !== undefined) {
         updateData.commissionType = body.commissionType === 'FIXED' ? 'FIXED' : 'PERCENTAGE';
      }
      if (body.commissionValue !== undefined) {
         updateData.commissionValue = Number(body.commissionValue) || 0;
      }

      let emailChanged = false;
      const oldEmail = currentUser.email ? currentUser.email.trim().toLowerCase() : null;
      let newEmail = '';

      if (body.email !== undefined) {
         newEmail = String(body.email).trim().toLowerCase();
         if (!newEmail) {
            return NextResponse.json({ error: 'O e-mail não pode ser vazio' }, { status: 400 });
         }

         const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
         if (!emailRegex.test(newEmail)) {
            return NextResponse.json({ error: 'Formato de e-mail inválido' }, { status: 400 });
         }

         if (newEmail !== oldEmail) {
            // Verifica se outro usuário já usa esse e-mail
            const existingUser = await prisma.user.findFirst({
               where: {
                  email: { equals: newEmail, mode: 'insensitive' },
                  NOT: { id: params.id }
               }
            });

            if (existingUser) {
               return NextResponse.json({ error: 'Este e-mail já está sendo utilizado por outro usuário' }, { status: 400 });
            }

            updateData.email = newEmail;
            emailChanged = true;
         }
      }

      if (body.newPassword) {
         const hashed = await bcrypt.hash(body.newPassword, 10);
         updateData.password = hashed;
      }

      const updatedUser = await prisma.user.update({
         where: { id: params.id },
         data: updateData,
         select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
            phone: true,
            cpf: true,
            commissionType: true,
            commissionValue: true,
            pixKey: true,
            sellerNotes: true,
            createdAt: true,
         }
      });

      // Se o e-mail mudou e a opção de sincronizar reservas estiver ativa (padrão true)
      let syncedReservationsCount = 0;
      if (emailChanged && oldEmail && body.syncReservations !== false) {
         try {
            const matchingReservations = await prisma.$queryRaw<Array<{ id: string; customerData: any }>>`
               SELECT id, "customerData" FROM "LocalReservation" 
               WHERE CAST("customerData" AS TEXT) ILIKE ${`%${oldEmail}%`}
            `;

            for (const res of matchingReservations) {
               let cd: any = res.customerData;
               const isString = typeof cd === 'string';
               if (isString) {
                  try { cd = JSON.parse(cd); } catch (e) { continue; }
               }
               if (!cd || typeof cd !== 'object') continue;

               let modified = false;

               const updateField = (obj: any, key: string) => {
                  if (obj && typeof obj[key] === 'string' && obj[key].trim().toLowerCase() === oldEmail) {
                     obj[key] = newEmail;
                     modified = true;
                  }
               };

               updateField(cd, 'email');
               if (cd.customer) updateField(cd.customer, 'email');
               if (cd.driver) updateField(cd.driver, 'email');
               if (cd.booking) {
                  updateField(cd.booking, 'email');
                  if (cd.booking.customer) updateField(cd.booking.customer, 'email');
                  if (cd.booking.driver) updateField(cd.booking.driver, 'email');
               }

               if (modified) {
                  await prisma.localReservation.update({
                     where: { id: res.id },
                     data: {
                        customerData: isString ? JSON.stringify(cd) : cd
                     }
                  });
                  syncedReservationsCount++;
               }
            }

            // Remove tokens de recuperação antigos para o email antigo
            await prisma.passwordResetToken.deleteMany({ where: { email: oldEmail } }).catch(() => {});
            await prisma.verificationToken.deleteMany({ where: { identifier: oldEmail } }).catch(() => {});
         } catch (syncErr) {
            console.error('Erro ao sincronizar reservas após alteração de e-mail:', syncErr);
         }
      }

      return NextResponse.json({
         ...updatedUser,
         syncedReservationsCount,
         emailChanged
      });
   } catch (error: any) {
      console.error('Error updating user:', error);
      if (error?.code === 'P2002') {
         return NextResponse.json({ error: 'Este e-mail já está cadastrado no sistema' }, { status: 400 });
      }
      return NextResponse.json({ error: 'Erro ao atualizar usuário' }, { status: 500 });
   }
}

// DELETE /api/admin/users/[id] - Delete user and all related data
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
   const stepUpErr = await requireStepUp2FA(req, 'USERS_WRITE', `Exclusão de usuário ID ${params.id}`);
   if (stepUpErr) return stepUpErr;

   try {
      const target = await prisma.user.findUnique({ where: { id: params.id }, select: { email: true } });
      if (target && isOwnerAccountEmail(target.email)) {
         return NextResponse.json(
            { error: 'A conta proprietária principal não pode ser excluída.' },
            { status: 403 }
         );
      }

      // Desvincula links de pagamento antes da exclusão para evitar erro de chave estrangeira
      await prisma.paymentLink.updateMany({ where: { sellerId: params.id }, data: { sellerId: null } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: params.id } });
      await prisma.account.deleteMany({ where: { userId: params.id } });
      await prisma.user.delete({ where: { id: params.id } });

      return NextResponse.json({ success: true });
   } catch (error: any) {
      console.error('Error deleting user:', error);
      return NextResponse.json({ error: 'Erro ao excluir usuário' }, { status: 500 });
   }
}
