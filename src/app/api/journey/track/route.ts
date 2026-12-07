import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseConsentFromCookieHeader } from "@/lib/tracking/consent";
import { extractAttributionFromRequest } from "@/lib/tracking/attribution";
import { makeCheckoutEventId, makeFunnelEventId } from "@/lib/tracking/eventId";
import { dispatchTrackingEvent, upsertTrackingAttribution } from "@/lib/tracking/dispatcher";
import type { CanonicalTrackingEvent } from "@/lib/tracking/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      sessionId,
      userId,
      step,
      // Step 1 data
      pickupStation,
      pickupStationName,
      returnStation,
      returnStationName,
      pickupDate,
      returnDate,
      pickupTime,
      returnTime,
      country,
      contractID,
      // Step 2 data
      selectedCar,
      selectedCarName,
      carPrice,
      // Step 3 data
      selectedExtras,
      // Coupon metadata (optional)
      couponCode,
      couponDiscountBRL,
      // Step 4 data
      paymentMethod,
      // Step 5 data
      resNumber,
      status,
    } = body;

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }

    // Get user agent and IP
    const userAgent = req.headers.get("user-agent") || undefined;
    const forwarded = req.headers.get("x-forwarded-for");
    const ipAddress = forwarded ? forwarded.split(",")[0].trim() : req.headers.get("x-real-ip") || undefined;

    // Try to find existing journey for this session
    const existing = await prisma.customerJourney.findFirst({
      where: { sessionId },
      orderBy: { createdAt: "desc" },
    });

    // Build update data based on step
    const updateData: any = {
      updatedAt: new Date(),
    };

    if (userId) updateData.userId = userId;
    if (userAgent) updateData.userAgent = userAgent;
    if (ipAddress) updateData.ipAddress = ipAddress;

    // Step 1: Search
    if (step >= 1) {
      if (pickupStation !== undefined) updateData.pickupStation = pickupStation;
      if (pickupStationName !== undefined) updateData.pickupStationName = pickupStationName;
      if (returnStation !== undefined) updateData.returnStation = returnStation;
      if (returnStationName !== undefined) updateData.returnStationName = returnStationName;
      if (pickupDate !== undefined) updateData.pickupDate = pickupDate;
      if (returnDate !== undefined) updateData.returnDate = returnDate;
      if (pickupTime !== undefined) updateData.pickupTime = pickupTime;
      if (returnTime !== undefined) updateData.returnTime = returnTime;
      if (country !== undefined) updateData.country = country;
      if (contractID !== undefined) updateData.contractID = contractID;
    }

    // Step 2: Vehicle Selection
    if (step >= 2) {
      if (selectedCar !== undefined) updateData.selectedCar = selectedCar;
      if (selectedCarName !== undefined) updateData.selectedCarName = selectedCarName;
      if (carPrice !== undefined) updateData.carPrice = carPrice;
    }

    // Step 3: Extras
    if (step >= 3) {
      if (selectedExtras !== undefined) {
        if (
          existing?.selectedExtras &&
          typeof existing.selectedExtras === "object" &&
          !Array.isArray(existing.selectedExtras) &&
          typeof selectedExtras === "object" &&
          !Array.isArray(selectedExtras)
        ) {
          updateData.selectedExtras = {
            ...(existing.selectedExtras as any),
            ...selectedExtras,
          };
        } else {
          updateData.selectedExtras = selectedExtras;
        }

        // Auto-fill carPrice or userId if available in selectedExtras
        if (updateData.carPrice === undefined && typeof selectedExtras === "object" && !Array.isArray(selectedExtras) && selectedExtras.carPrice) {
          updateData.carPrice = Number(selectedExtras.carPrice);
        }
        if (!updateData.userId && !existing?.userId && typeof selectedExtras === "object" && !Array.isArray(selectedExtras) && selectedExtras.customer?.name) {
          updateData.userId = `${selectedExtras.customer.name} (${selectedExtras.customer.email || ""})`.trim();
        }
      }
    }

    // Persiste cupom em selectedExtras JSON em qualquer passo (Steps 1-5) quando informado
    if (couponCode) {
      const baseExtras =
        (updateData.selectedExtras && typeof updateData.selectedExtras === "object" && !Array.isArray(updateData.selectedExtras))
          ? updateData.selectedExtras
          : (existing?.selectedExtras && typeof existing.selectedExtras === "object" && !Array.isArray(existing.selectedExtras))
            ? (existing.selectedExtras as any)
            : {};
      updateData.selectedExtras = {
        ...baseExtras,
        couponCode: String(couponCode).toUpperCase().trim(),
        ...(couponDiscountBRL !== undefined ? { couponDiscountBRL: Number(couponDiscountBRL) || 0 } : {}),
      };
    }

    // Step 4: Checkout
    if (step >= 4) {
      if (paymentMethod !== undefined) updateData.paymentMethod = paymentMethod;
    }

    // Step 5: Completed
    if (step >= 5) {
      if (resNumber !== undefined) updateData.resNumber = resNumber;
    }

    // Always update currentStep to the highest step reached
    if (step && (!existing || step > existing.currentStep)) {
      updateData.currentStep = step;
    }

    // Update status
    if (status === "COMPLETED") {
      updateData.status = "COMPLETED";
      updateData.abandonedAt = null;
    } else if (status === "ABANDONED") {
      updateData.status = "ABANDONED";
      updateData.abandonedAt = body.abandonedAt || `Etapa ${step}`;
    } else if (existing?.status === "ABANDONED" && status !== "ABANDONED") {
      updateData.status = "IN_PROGRESS";
      updateData.abandonedAt = null;
    }

    let journey;

    if (existing) {
      journey = await prisma.customerJourney.update({
        where: { id: existing.id },
        data: updateData,
      });
    } else {
      journey = await prisma.customerJourney.create({
        data: {
          sessionId,
          userId: userId || undefined,
          currentStep: step || 1,
          status: status || "IN_PROGRESS",
          userAgent: userAgent || undefined,
          ipAddress: ipAddress || undefined,
          ...updateData,
        },
      });
    }

    // Persistência não-bloqueante de atribuição e eventos de funil (P0 InitiateCheckout / P1 Search, ViewContent, AddToCart)
    try {
      const reqConsent = parseConsentFromCookieHeader(req.headers.get("cookie"));
      const reqAttr = extractAttributionFromRequest(req.headers, body?.attribution || null);

      await upsertTrackingAttribution({
        sessionId,
        journeyId: journey.id,
        resNumber: resNumber || null,
        attribution: reqAttr,
        consent: reqConsent,
      });

      const stepNum = Number(step || 0);
      let canonicalEvent: CanonicalTrackingEvent | null = null;
      let eventId = "";

      if (status !== "ABANDONED" && stepNum === 1) {
        canonicalEvent = "Search";
        eventId = makeFunnelEventId("search", sessionId, pickupStation || "all");
      } else if (status !== "ABANDONED" && stepNum === 2) {
        canonicalEvent = "ViewContent";
        eventId = makeFunnelEventId("view", sessionId, selectedCar || "car");
      } else if (status !== "ABANDONED" && stepNum === 3) {
        canonicalEvent = "AddToCart";
        eventId = makeFunnelEventId("cart", sessionId, journey.selectedCar || selectedCar || "car");
      } else if (status !== "ABANDONED" && stepNum === 4) {
        canonicalEvent = "InitiateCheckout";
        eventId = makeCheckoutEventId(journey.id);
      }

      if (canonicalEvent && eventId) {
        const stCountry = String(journey.country || country || "").toUpperCase() || undefined;
        const val = Number(journey.carPrice || carPrice || 0);
        await dispatchTrackingEvent({
          eventName: canonicalEvent,
          eventId,
          eventSourceUrl: stepNum === 4 ? "https://www.europcar.com.br/checkout" : "https://www.europcar.com.br/reservation/vehicles",
          journeyId: journey.id,
          sessionId,
          isSandbox: false,
          consent: reqConsent,
          attribution: reqAttr,
          userData: {
            clientIpAddress: ipAddress,
            clientUserAgent: userAgent,
          },
          commerce: {
            value: val > 0 ? val : undefined,
            currency: "BRL",
            pickupStation: journey.pickupStation || undefined,
            returnStation: journey.returnStation || undefined,
            stationCountry: stCountry,
            isInternational: Boolean(stCountry && stCountry !== "BR"),
            searchTerm: journey.pickupStation || undefined,
            contentIds: journey.selectedCar ? [journey.selectedCar] : undefined,
            contentType: "product",
          },
        });
      }
    } catch (trackErr: any) {
      console.warn("[Journey Track] Falha isolada de tracking:", trackErr?.message);
    }

    return NextResponse.json({ success: true, journeyId: journey.id });
  } catch (error: any) {
    console.error("[Journey Track Error]", error);
    return NextResponse.json({ error: error.message || "Internal error" }, { status: 500 });
  }
}
