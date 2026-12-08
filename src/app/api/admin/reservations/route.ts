import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
export const dynamic = 'force-dynamic';



export async function GET(req: Request) {
   if (!(await checkAdmin())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
   }

   try {
      const { searchParams } = new URL(req.url);
      const statusFilter = searchParams.get('status');
      const opStatusFilter = searchParams.get('operationalStatus');
      const search = searchParams.get('search');
      const startDate = searchParams.get('startDate');
      const endDate = searchParams.get('endDate');
      const pageParam = searchParams.get('page');
      const limitParam = searchParams.get('limit');
      const isPaginated = pageParam !== null && pageParam !== '';
      const page = Math.max(1, parseInt(pageParam || '1', 10) || 1);
      const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN;
      const pageSize = isPaginated
         ? Math.min(100, Math.max(1, Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 15))
         : (Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(500, parsedLimit) : null);
      const offset = (page - 1) * (pageSize || 15);

      // Se tem busca de texto, usar raw query para ILIKE no JSON (case-insensitive)
      if (search) {
         const conditions: string[] = [];
         const params: any[] = [];
         let paramIndex = 1;

         // Busca no resNumber
         conditions.push(`"resNumber" ILIKE $${paramIndex}`);
         params.push(`%${search}%`);
         paramIndex++;

         // Busca no merchantOrderId
         conditions.push(`"merchantOrderId" ILIKE $${paramIndex}`);
         params.push(`%${search}%`);
         paramIndex++;

         // Busca dentro do JSON customerData (cast para texto para ILIKE)
         conditions.push(`CAST("customerData" AS TEXT) ILIKE $${paramIndex}`);
         params.push(`%${search}%`);
         paramIndex++;

         let whereSql = `WHERE (${conditions.join(' OR ')})`;

         // Filtro por status
         if (statusFilter && statusFilter !== 'ALL') {
            if (statusFilter === 'CANCELLED') {
               whereSql += ` AND ("status" = 'CANCELLED' OR "status" = 'CANCELLED_GREENWAY')`;
            } else if (statusFilter === 'PIX_PAID') {
               whereSql += ` AND ("status" IN ('CONFIRMED_PREPAID', 'CONFIRMED', 'ON_REQUEST')) AND (CAST("customerData" AS TEXT) LIKE '%"paymentMethod":"PIX"%')`;
            } else if (statusFilter === 'CREDIT_CARD') {
               whereSql += ` AND ("status" = 'CONFIRMED_PREPAID') AND (CAST("customerData" AS TEXT) NOT LIKE '%"paymentMethod":"PIX"%')`;
            } else {
               whereSql += ` AND "status" = $${paramIndex}`;
               params.push(statusFilter);
               paramIndex++;
            }
         }

         // Filtro por status operacional
         if (opStatusFilter && opStatusFilter !== 'ALL') {
            if (opStatusFilter === 'R') {
               whereSql += ` AND ("operationalStatus" = 'R' OR "operationalStatus" IS NULL)`;
            } else if (opStatusFilter === 'ACTIVE') {
               whereSql += ` AND ("operationalStatus" IN ('R', 'S', 'CF') OR "operationalStatus" IS NULL)`;
            } else if (opStatusFilter === 'DONE') {
               whereSql += ` AND "operationalStatus" IN ('CC', 'CP', 'CO', 'TD', 'NS')`;
            } else {
               whereSql += ` AND "operationalStatus" = $${paramIndex}`;
               params.push(opStatusFilter);
               paramIndex++;
            }
         }

         // Filtro por data (com timezone BRT América/São Paulo UTC-3)
         if (startDate) {
            const start = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
               ? new Date(`${startDate}T00:00:00-03:00`)
               : new Date(startDate);
            whereSql += ` AND "createdAt" >= $${paramIndex}`;
            params.push(start);
            paramIndex++;
         }
         if (endDate) {
            const end = /^\d{4}-\d{2}-\d{2}$/.test(endDate)
               ? new Date(`${endDate}T23:59:59.999-03:00`)
               : new Date(endDate);
            whereSql += ` AND "createdAt" <= $${paramIndex}`;
            params.push(end);
            paramIndex++;
         }

         const serializeRows = (rows: any[]) =>
            rows.map((r: any) => ({
               ...r,
               amountInCents: r.amountInCents ? Number(r.amountInCents) : null,
            }));

         if (isPaginated) {
            const limitVal = pageSize || 15;
            const countSql = `SELECT COUNT(*)::int AS total FROM "LocalReservation" ${whereSql}`;
            const dataSql = `SELECT * FROM "LocalReservation" ${whereSql} ORDER BY "createdAt" DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
            const [countRows, rawReservations] = await Promise.all([
               prisma.$queryRawUnsafe<any[]>(countSql, ...params),
               prisma.$queryRawUnsafe<any[]>(dataSql, ...params, limitVal, offset),
            ]);
            const total = Number(countRows?.[0]?.total || 0);
            return NextResponse.json({
               items: serializeRows(rawReservations),
               total,
               page,
               pageSize: limitVal,
               totalPages: Math.max(1, Math.ceil(total / limitVal)),
            });
         }

         let sql = `SELECT * FROM "LocalReservation" ${whereSql} ORDER BY "createdAt" DESC`;
         const listParams = [...params];
         if (pageSize) {
            sql += ` LIMIT $${paramIndex}`;
            listParams.push(pageSize);
         }
         const rawReservations: any[] = await prisma.$queryRawUnsafe(sql, ...listParams);
         return NextResponse.json(serializeRows(rawReservations));
      }

      // Sem busca de texto — usar Prisma com array de condições AND para evitar conflitos de OR
      const andConditions: any[] = [];

      if (statusFilter && statusFilter !== 'ALL') {
         if (statusFilter === 'CANCELLED') {
            andConditions.push({ status: { in: ['CANCELLED', 'CANCELLED_GREENWAY'] } });
         } else if (statusFilter === 'PIX_PAID') {
            andConditions.push({
               status: { in: ['CONFIRMED_PREPAID', 'CONFIRMED', 'ON_REQUEST'] },
               customerData: { contains: '"paymentMethod":"PIX"' }
            });
         } else if (statusFilter === 'CREDIT_CARD') {
            andConditions.push({
               status: 'CONFIRMED_PREPAID',
               NOT: { customerData: { contains: '"paymentMethod":"PIX"' } }
            });
         } else {
            andConditions.push({ status: statusFilter });
         }
      }

      if (opStatusFilter && opStatusFilter !== 'ALL') {
         if (opStatusFilter === 'R') {
            andConditions.push({
               OR: [
                  { operationalStatus: 'R' },
                  { operationalStatus: null }
               ]
            });
         } else if (opStatusFilter === 'ACTIVE') {
            andConditions.push({
               OR: [
                  { operationalStatus: { in: ['R', 'S', 'CF'] } },
                  { operationalStatus: null }
               ]
            });
         } else if (opStatusFilter === 'DONE') {
            andConditions.push({
               operationalStatus: { in: ['CC', 'CP', 'CO', 'TD', 'NS'] }
            });
         } else {
            andConditions.push({ operationalStatus: opStatusFilter });
         }
      }

      if (startDate || endDate) {
         const dateClause: any = {};
         if (startDate) {
            dateClause.gte = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
               ? new Date(`${startDate}T00:00:00-03:00`)
               : new Date(startDate);
         }
         if (endDate) {
            dateClause.lte = /^\d{4}-\d{2}-\d{2}$/.test(endDate)
               ? new Date(`${endDate}T23:59:59.999-03:00`)
               : new Date(endDate);
         }
         andConditions.push({ createdAt: dateClause });
      }

      const where = andConditions.length > 0 ? { AND: andConditions } : {};

      if (isPaginated) {
         const limitVal = pageSize || 15;
         const [total, reservations] = await Promise.all([
            prisma.localReservation.count({ where }),
            prisma.localReservation.findMany({
               where,
               orderBy: { createdAt: 'desc' },
               take: limitVal,
               skip: offset,
            }),
         ]);
         return NextResponse.json({
            items: reservations,
            total,
            page,
            pageSize: limitVal,
            totalPages: Math.max(1, Math.ceil(total / limitVal)),
         });
      }

      const reservations = await prisma.localReservation.findMany({
         where,
         orderBy: { createdAt: 'desc' },
         ...(pageSize ? { take: pageSize } : {}),
      });

      return NextResponse.json(reservations);
   } catch (error: any) {
      console.error('Error fetching reservations:', error);
      return NextResponse.json({ error: 'Erro ao buscar reservas' }, { status: 500 });
   }
}
