import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { requireStepUp2FA } from '@/lib/security/twoFactor';



// GET — Retorna a configuração atual de manutenção
export async function GET() {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const config = await prisma.maintenanceConfig.findFirst({
         orderBy: { updatedAt: 'desc' }
      });
      return NextResponse.json(config || { redirectUrl: '', isActive: false, returnDate: null, reason: '' });
   } catch (error: any) {
      console.error('Maintenance API error:', error);
      return NextResponse.json({ error: 'Erro ao carregar configuração' }, { status: 500 });
   }
}

// POST — Cria ou atualiza a configuração de manutenção
export async function POST(request: Request) {
   const stepUpErr = await requireStepUp2FA(request, 'MAINTENANCE_WRITE', 'Atualização de configuração do Modo Manutenção');
   if (stepUpErr) return stepUpErr;

   try {
      const { redirectUrl, isActive, returnDate, reason } = await request.json();

      if (!redirectUrl || typeof redirectUrl !== 'string') {
         return NextResponse.json({ error: 'URL de redirecionamento é obrigatória' }, { status: 400 });
      }

      // Validate URL format
      try {
         new URL(redirectUrl);
      } catch {
         return NextResponse.json({ error: 'URL inválida. Insira uma URL completa (ex: https://exemplo.com)' }, { status: 400 });
      }

      const existing = await prisma.maintenanceConfig.findFirst({
         orderBy: { updatedAt: 'desc' }
      });

      let config;
      if (existing) {
         config = await prisma.maintenanceConfig.update({
            where: { id: existing.id },
            data: {
               redirectUrl,
               isActive: isActive ?? false,
               returnDate: returnDate ? new Date(returnDate) : null,
               reason: reason || null,
            }
         });
      } else {
         config = await prisma.maintenanceConfig.create({
            data: {
               redirectUrl,
               isActive: isActive ?? false,
               returnDate: returnDate ? new Date(returnDate) : null,
               reason: reason || null,
            }
         });
      }

      return NextResponse.json({ success: true, config });
   } catch (error: any) {
      console.error('Maintenance API error:', error);
      return NextResponse.json({ error: 'Erro ao salvar configuração' }, { status: 500 });
   }
}

// PATCH — Toggle ativar/desativar manutenção
export async function PATCH(request: Request) {
   const stepUpErr = await requireStepUp2FA(request, 'MAINTENANCE_WRITE', 'Ativação/desativação do Modo Manutenção');
   if (stepUpErr) return stepUpErr;

   try {
      const { isActive } = await request.json();

      const existing = await prisma.maintenanceConfig.findFirst({
         orderBy: { updatedAt: 'desc' }
      });

      if (!existing) {
         return NextResponse.json({ error: 'Nenhuma configuração encontrada. Cadastre uma URL primeiro.' }, { status: 404 });
      }

      const config = await prisma.maintenanceConfig.update({
         where: { id: existing.id },
         data: { isActive: Boolean(isActive) }
      });

      return NextResponse.json({ success: true, config });
   } catch (error: any) {
      console.error('Maintenance API error:', error);
      return NextResponse.json({ error: 'Erro ao atualizar status' }, { status: 500 });
   }
}
