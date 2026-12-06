import prisma from "@/lib/prisma";
import { parseConsentState, getDefaultRestrictiveConsent } from "@/lib/tracking/consent";
import { makeAbandonmentEventId } from "@/lib/tracking/eventId";
import { dispatchTrackingEvent } from "@/lib/tracking/dispatcher";

/**
 * Automatically marks inactive customer journeys as ABANDONED.
 * A journey is considered abandoned if:
 * 1. Its status is currently 'IN_PROGRESS'
 * 2. Its last update (updatedAt) was more than inactivityMinutes ago (default 30 mins)
 *
 * Sets status = 'ABANDONED' and abandonedAt = 'Etapa X' (based on currentStep).
 * Para jornadas que chegaram ao checkout (currentStep >= 4) sem reserva concluída,
 * dispara CheckoutAbandoned uma única vez por episódio, respeitando consentimento LGPD.
 */
export async function markAbandonedJourneys(inactivityMinutes: number = 30): Promise<number> {
  try {
    const threshold = new Date(Date.now() - inactivityMinutes * 60 * 1000);
    const staleJourneys = await prisma.customerJourney.findMany({
      where: {
        status: "IN_PROGRESS",
        updatedAt: { lte: threshold },
      },
      select: {
        id: true,
        sessionId: true,
        currentStep: true,
        abandonedAt: true,
        resNumber: true,
        carPrice: true,
        selectedCar: true,
        selectedExtras: true,
        pickupStation: true,
        returnStation: true,
        country: true,
        paymentMethod: true,
        userAgent: true,
        ipAddress: true,
      },
      take: 200,
    });

    if (staleJourneys.length === 0) return 0;

    await Promise.all(
      staleJourneys.map((j) =>
        prisma.customerJourney.updateMany({
          where: { id: j.id, status: "IN_PROGRESS" },
          data: {
            status: "ABANDONED",
            abandonedAt: j.abandonedAt || `Etapa ${j.currentStep}`,
          },
        })
      )
    );

    // Dispara CheckoutAbandoned (P0) apenas para abandonos reais de checkout (etapa >= 4) sem reserva
    for (const j of staleJourneys) {
      if (j.currentStep < 4 || j.resNumber) continue;
      try {
        // Verifica se esta sessão já converteu depois ou gerou uma reserva paga recente
        const attr = await prisma.trackingAttribution.findUnique({
          where: { sessionId: j.sessionId },
        }).catch(() => null);

        if (attr?.resNumber) {
          const confirmedRes = await prisma.localReservation.findUnique({
            where: { resNumber: attr.resNumber },
            select: { status: true },
          }).catch(() => null);
          if (confirmedRes && ["CONFIRMED_PREPAID", "CONFIRMED_NON_PREPAID", "ON_REQUEST"].includes(confirmedRes.status)) {
            continue;
          }
        }

        const consent = attr?.consentSnapshot
          ? parseConsentState(attr.consentSnapshot)
          : getDefaultRestrictiveConsent();

        const extras = (j.selectedExtras && typeof j.selectedExtras === "object" ? j.selectedExtras : {}) as any;
        const cust = extras.customer || {};
        const nameParts = String(cust.name || "").trim().split(/\s+/);
        const totalVal = Number(extras.totalPrice || j.carPrice || 0);
        const stCountry = String(j.country || "").toUpperCase() || undefined;

        await dispatchTrackingEvent({
          eventName: "CheckoutAbandoned",
          eventId: makeAbandonmentEventId(j.id, 1),
          eventSourceUrl: "https://www.europcar.com.br/checkout",
          journeyId: j.id,
          sessionId: j.sessionId,
          isSandbox: false,
          consent,
          attribution: attr
            ? {
                firstTouch: attr.firstTouch as any,
                lastTouch: attr.lastTouch as any,
                fbp: attr.fbp || undefined,
                fbc: attr.fbc || undefined,
                gaClientId: attr.gaClientId || undefined,
              }
            : undefined,
          userData: {
            email: cust.email || undefined,
            phone: cust.phone || undefined,
            firstName: nameParts[0] || undefined,
            lastName: nameParts.slice(1).join(" ") || undefined,
            clientIpAddress: j.ipAddress || undefined,
            clientUserAgent: j.userAgent || undefined,
          },
          commerce: {
            value: totalVal > 0 ? totalVal : undefined,
            currency: "BRL",
            paymentMethod: j.paymentMethod || undefined,
            pickupStation: j.pickupStation || undefined,
            returnStation: j.returnStation || undefined,
            stationCountry: stCountry,
            isInternational: Boolean(stCountry && stCountry !== "BR"),
            contentIds: j.selectedCar ? [j.selectedCar] : undefined,
            abandonedStep: j.currentStep,
          },
        });
      } catch (trackErr: any) {
        console.warn(`[markAbandonedJourneys] Falha isolada ao disparar CheckoutAbandoned para ${j.id}:`, trackErr?.message);
      }
    }

    return staleJourneys.length;
  } catch (err) {
    console.error("[markAbandonedJourneys Error]", err);
    return 0;
  }
}
