import type { FastifyInstance } from "fastify";
import { z } from "zod";
import Stripe from "stripe";
import { env } from "../env.js";
import { getRequestedLocale, requireAnalysisAccess, requireSession } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";
import { calculatePromoDiscount, normalizePromoCode, validatePromoCode } from "../services/promoCodes.js";
import { getReportPriceConfig, formatPriceLabel } from "../services/pricing.js";
import { activateStarterBundle, claimStarterReport, getStarterBundleAccess, getStarterBundleConfig } from "../services/starterBundle.js";
import { recordTrafficConversion } from "../services/webTraffic.js";
import { createReportGateCheckout, isReportGatePaid, parseReportGateCallback, verifyReportGateCallback } from "../services/reportPaymentGate.js";
import { handleCoachCheckoutCompleted, handleCoachInvoicePaid, handleCoachRefund, handleCoachSubscriptionLifecycle } from "../services/coachCommerce.js";
import {
  recordPaymentConversionForPayment,
  recordPaymentConversionReversalForPayment,
  recordSubscriptionInvoiceConversion,
  recordSubscriptionInvoiceConversionReversal
} from "../services/partnerCore.js";

const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;

const createIntentSchema = z.object({
  analysisId: z.string(),
  promoCode: z.string().trim().min(1).max(64).optional(),
  productCode: z.enum(["REPORT", "STARTER"]).default("REPORT"),
  currency: z.enum(["eur", "rub"]).optional()
});

async function resolvePromoDiscount(rawCode: string | undefined, amount: number, currency: string) {
  if (!rawCode) {
    return { promo: null, discountAmount: 0 };
  }

  const code = normalizePromoCode(rawCode);
  const promo = await prisma.promoCode.findUnique({ where: { code } });
  validatePromoCode(promo, amount, currency);

  return {
    promo,
    discountAmount: calculatePromoDiscount(promo!, amount)
  };
}

export async function paymentRoutes(app: FastifyInstance) {
  app.get("/api/payments/config", async () => {
    const [price, bundle] = await Promise.all([getReportPriceConfig(), getStarterBundleConfig()]);
    return { ...price, starterBundle: { ...bundle, eurLabel: formatPriceLabel(bundle.amountEur, "eur"), rubLabel: formatPriceLabel(bundle.amountRub, "rub"),
      checkoutAvailable: Boolean(env.REPORT_PAYMENT_GATE_ENABLED && env.REPORT_PAYMENT_GATE_KEY && Buffer.byteLength(env.REPORT_PAYMENT_GATE_CALLBACK_SECRET ?? "", "utf8") >= 32) } };
  });

  app.get("/api/payments/bundle-access", async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    return getStarterBundleAccess(session.userId);
  });

  app.get("/api/payments/order/:analysisId", async (request, reply) => {
    const { analysisId } = request.params as { analysisId: string };
    const access = await requireAnalysisAccess(request, reply, analysisId);
    if (!access) return;
    const payment = access.analysis.payment;
    if (!payment || payment.status !== "PENDING") return { order: null };
    return { order: {
      productCode: payment.productCode, currency: payment.currency, priceLabel: formatPriceLabel(payment.amount, payment.currency),
      bundleName: payment.bundleName, navigatorMonths: payment.bundleNavigatorMonths, repeatDiagnostics: payment.bundleRepeatCredits
    } };
  });

  app.post("/api/payments/claim-bundle-report", async (request, reply) => {
    const body = z.object({ analysisId: z.string().min(1) }).parse(request.body);
    const access = await requireAnalysisAccess(request, reply, body.analysisId);
    if (!access) return;
    if (!access.session.userId) return reply.code(401).send({ error: "Sign in to use included diagnostics" });
    try {
      await claimStarterReport(access.session.userId, body.analysisId);
      return { url: `${env.APP_ORIGIN}/report/${encodeURIComponent(body.analysisId)}/full` };
    } catch { return reply.code(409).send({ error: "Included diagnostic is unavailable or another payment is pending" }); }
  });

  app.post("/api/payments/create-intent", async (request, reply) => {
    const body = createIntentSchema.parse(request.body);
    if (body.productCode !== "REPORT") return reply.code(409).send({ error: "Use hosted checkout for bundles" });
    const access = await requireAnalysisAccess(request, reply, body.analysisId);
    if (!access) return;
    const analysis = access.analysis;
    if (!analysis || analysis.status !== "DONE") return reply.code(400).send({ error: "Analysis not ready" });
    if (env.REPORT_PAYMENT_GATE_ENABLED || analysis.payment?.viaPaymentGate) {
      return reply.code(409).send({ error: "Use the report checkout to complete payment" });
    }
    if (analysis.payment?.status === "SUCCEEDED") {
      return {
        clientSecret: null,
        paymentIntentId: analysis.payment.stripePaymentIntentId,
        status: analysis.payment.status,
        amount: analysis.payment.amount,
        originalAmount: analysis.payment.originalAmount ?? analysis.payment.amount,
        discountAmount: analysis.payment.discountAmount,
        currency: analysis.payment.currency,
        promoCode: null
      };
    }

    await recordTrafficConversion(request, "REPORT_CHECKOUT", `report:${analysis.id}`);
    const price = await getReportPriceConfig();
    let promoResult: Awaited<ReturnType<typeof resolvePromoDiscount>>;
    try {
      promoResult = await resolvePromoDiscount(body.promoCode, price.amount, price.currency);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid promo code";
      return reply.code(400).send({ error: message });
    }
    const finalAmount = price.amount - promoResult.discountAmount;
    if (price.currency.toLowerCase() === "usd" && finalAmount > 0 && finalAmount < 50) {
      return reply.code(400).send({ error: "Discounted amount is below Stripe minimum charge" });
    }

    if (finalAmount === 0) {
      const payment = await prisma.$transaction(async (tx) => {
        const nextPayment = await tx.payment.upsert({
          where: { analysisId: analysis.id },
          update: {
            stripePaymentIntentId: `promo_${analysis.id}_${Date.now()}`,
            status: "SUCCEEDED",
            originalAmount: price.amount,
            discountAmount: promoResult.discountAmount,
            amount: 0,
            currency: price.currency,
            promoCodeId: promoResult.promo?.id ?? null,
            paidAt: new Date()
          },
          create: {
            analysisId: analysis.id,
            stripePaymentIntentId: `promo_${analysis.id}_${Date.now()}`,
            originalAmount: price.amount,
            discountAmount: promoResult.discountAmount,
            amount: 0,
            currency: price.currency,
            status: "SUCCEEDED",
            promoCodeId: promoResult.promo?.id ?? null,
            userId: analysis.userId,
            paidAt: new Date()
          }
        });
        if (promoResult.promo) {
          await tx.promoCode.update({
            where: { id: promoResult.promo.id },
            data: { redemptions: { increment: 1 } }
          });
        }
        return nextPayment;
      });
      await prisma.analyticsEvent.create({
        data: {
          name: "payment_succeeded",
          locale: analysis.locale,
          sessionId: access.session.id,
          userId: access.session.userId,
          analysisId: analysis.id,
          properties: {
            paymentIntentId: payment.stripePaymentIntentId,
            originalAmount: price.amount,
            discountAmount: promoResult.discountAmount,
            promoCode: promoResult.promo?.code
          }
        }
      });
      await recordPaymentConversionForPayment(payment.id)
        .catch((error) => app.log.error({ error, paymentId: payment.id }, "partner payment conversion failed"));
      return {
        clientSecret: null,
        paymentIntentId: payment.stripePaymentIntentId,
        status: payment.status,
        amount: payment.amount,
        originalAmount: payment.originalAmount ?? price.amount,
        discountAmount: payment.discountAmount,
        currency: payment.currency,
        promoCode: promoResult.promo?.code ?? null
      };
    }

    if (!stripe) {
      if (env.NODE_ENV === "production" || !env.DEV_TOOLS_ENABLED) {
        return reply.code(501).send({ error: "Stripe is not configured" });
      }
      const payment = await prisma.payment.upsert({
        where: { analysisId: analysis.id },
        update: {
          status: "SUCCEEDED",
          originalAmount: price.amount,
          discountAmount: promoResult.discountAmount,
          amount: finalAmount,
          currency: price.currency,
          promoCodeId: promoResult.promo?.id ?? null,
          paidAt: new Date()
        },
        create: {
          analysisId: analysis.id,
          stripePaymentIntentId: `dev_${analysis.id}`,
          originalAmount: price.amount,
          discountAmount: promoResult.discountAmount,
          amount: finalAmount,
          currency: price.currency,
          status: "SUCCEEDED",
          promoCodeId: promoResult.promo?.id ?? null,
          userId: analysis.userId,
          paidAt: new Date()
        }
      });
      await recordPaymentConversionForPayment(payment.id)
        .catch((error) => app.log.error({ error, paymentId: payment.id }, "partner payment conversion failed"));
      return {
        clientSecret: "dev_client_secret",
        paymentIntentId: payment.stripePaymentIntentId,
        status: payment.status,
        amount: payment.amount,
        originalAmount: payment.originalAmount ?? price.amount,
        discountAmount: payment.discountAmount,
        currency: payment.currency,
        promoCode: promoResult.promo?.code ?? null
      };
    }

    const intent = await stripe.paymentIntents.create({
      amount: finalAmount,
      currency: price.currency,
      automatic_payment_methods: { enabled: true },
      metadata: {
        analysisId: analysis.id,
        sessionId: analysis.sessionId,
        originalAmount: String(price.amount),
        discountAmount: String(promoResult.discountAmount),
        promoCodeId: promoResult.promo?.id ?? "",
        promoCode: promoResult.promo?.code ?? ""
      }
    });
    await prisma.payment.upsert({
      where: { analysisId: analysis.id },
      update: {
        stripePaymentIntentId: intent.id,
        status: "PENDING",
        originalAmount: price.amount,
        discountAmount: promoResult.discountAmount,
        amount: finalAmount,
        currency: price.currency,
        promoCodeId: promoResult.promo?.id ?? null,
        paidAt: null
      },
      create: {
        analysisId: analysis.id,
        stripePaymentIntentId: intent.id,
        originalAmount: price.amount,
        discountAmount: promoResult.discountAmount,
        amount: finalAmount,
        currency: price.currency,
        promoCodeId: promoResult.promo?.id ?? null,
        userId: analysis.userId
      }
    });
    await prisma.analyticsEvent.create({
      data: {
        name: "payment_started",
        locale: analysis.locale,
        sessionId: access.session.id,
        userId: access.session.userId,
        analysisId: analysis.id,
        properties: {
          paymentIntentId: intent.id,
          originalAmount: price.amount,
          discountAmount: promoResult.discountAmount,
          amount: finalAmount,
          promoCode: promoResult.promo?.code
        }
      }
    });
    return {
      clientSecret: intent.client_secret,
      paymentIntentId: intent.id,
      status: "PENDING",
      amount: finalAmount,
      originalAmount: price.amount,
      discountAmount: promoResult.discountAmount,
      currency: price.currency,
      promoCode: promoResult.promo?.code ?? null
    };
  });

  app.post("/api/payments/create-checkout-session", async (request, reply) => {
    const body = createIntentSchema.parse(request.body);
    const access = await requireAnalysisAccess(request, reply, body.analysisId);
    if (!access) return;
    const analysis = access.analysis;
    if (!analysis || analysis.status !== "DONE") return reply.code(400).send({ error: "Analysis not ready" });
    if (analysis.payment?.status === "SUCCEEDED") {
      return {
        url: `${env.APP_ORIGIN}/report/${analysis.id}/full`,
        sessionId: analysis.payment.gateCheckoutId ?? analysis.payment.stripeCheckoutSessionId ?? analysis.payment.stripePaymentIntentId ?? analysis.payment.id,
        amount: analysis.payment.amount,
        originalAmount: analysis.payment.originalAmount ?? analysis.payment.amount,
        discountAmount: analysis.payment.discountAmount,
        currency: analysis.payment.currency,
        promoCode: null
      };
    }

    const isBundle = body.productCode === "STARTER";
    if (isBundle && !access.session.userId) return reply.code(401).send({ error: "Sign in to buy a bundle" });
    if (isBundle && ((!env.REPORT_PAYMENT_GATE_ENABLED && !analysis.payment?.gateCheckoutUrl) || body.promoCode)) return reply.code(409).send({ error: "Bundle checkout is unavailable or does not accept this promo code" });
    if (analysis.payment && ((analysis.payment.productCode ?? "REPORT") !== body.productCode ||
        (isBundle && analysis.payment.currency !== (body.currency ?? "eur")))) {
      return reply.code(409).send({ error: "Complete the existing payment before selecting another offer or currency" });
    }
    const bundle = isBundle ? await getStarterBundleConfig() : null;
    if (bundle && !bundle.enabled && !analysis.payment) return reply.code(409).send({ error: "Bundle is not available" });

    const gateRequested = (env.REPORT_PAYMENT_GATE_ENABLED && !analysis.payment) || analysis.payment?.viaPaymentGate;
    const existingGatePayment = analysis.payment?.viaPaymentGate ? analysis.payment : null;
    let expiredStripeCheckoutId: string | undefined;
    if (existingGatePayment && !env.REPORT_PAYMENT_GATE_ENABLED && !existingGatePayment.gateCheckoutUrl) {
      return reply.code(503).send({ error: "Payment checkout is temporarily unavailable" });
    }
    if (env.REPORT_PAYMENT_GATE_ENABLED && analysis.payment && !analysis.payment.viaPaymentGate) {
      // Do not create another charge for a report with an outstanding legacy checkout.
      const payment = analysis.payment;
      if (!stripe || !payment.stripeCheckoutSessionId) return reply.code(409).send({ error: "Check the existing Stripe payment before starting a new checkout" });
      const existing = await stripe.checkout.sessions.retrieve(payment.stripeCheckoutSessionId);
      if (existing.status === "open" && existing.url) {
        return {
          url: existing.url, sessionId: existing.id, amount: payment.amount,
          originalAmount: payment.originalAmount ?? payment.amount, discountAmount: payment.discountAmount, currency: payment.currency
        };
      }
      if (existing.status !== "expired" || existing.payment_status !== "unpaid") {
        return reply.code(409).send({ error: "Check the existing Stripe payment before starting a new checkout" });
      }
      expiredStripeCheckoutId = existing.id;
    }

    await recordTrafficConversion(request, "REPORT_CHECKOUT", `report:${analysis.id}`);
    const price = isBundle && bundle ? {
      amount: (body.currency ?? "eur") === "rub" ? bundle.amountRub : bundle.amountEur,
      currency: body.currency ?? "eur"
    } : await getReportPriceConfig();
    let promoResult: Awaited<ReturnType<typeof resolvePromoDiscount>>;
    try {
      promoResult = existingGatePayment ? { promo: null, discountAmount: 0 } : await resolvePromoDiscount(body.promoCode, price.amount, price.currency);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid promo code";
      return reply.code(400).send({ error: message });
    }
    const finalAmount = price.amount - promoResult.discountAmount;
    if (!existingGatePayment && price.currency.toLowerCase() === "usd" && finalAmount > 0 && finalAmount < 50) {
      return reply.code(400).send({ error: "Discounted amount is below Stripe minimum charge" });
    }

    if (finalAmount === 0 && !existingGatePayment) {
      const payment = await prisma.$transaction(async (tx) => {
        const paymentIntentId = `promo_${analysis.id}_${Date.now()}`;
        if (gateRequested) {
          const inserted = await tx.payment.createMany({
            data: {
              analysisId: analysis.id, userId: analysis.userId, stripePaymentIntentId: paymentIntentId,
              status: "SUCCEEDED", amount: 0, originalAmount: price.amount, discountAmount: promoResult.discountAmount,
              currency: price.currency, promoCodeId: promoResult.promo?.id ?? null, paidAt: new Date()
            },
            skipDuplicates: true
          });
          if (!inserted.count) return null;
          if (promoResult.promo) {
            await tx.promoCode.update({ where: { id: promoResult.promo.id }, data: { redemptions: { increment: 1 } } });
          }
          return tx.payment.findUniqueOrThrow({ where: { analysisId: analysis.id } });
        }
        const nextPayment = await tx.payment.upsert({
          where: { analysisId: analysis.id },
          update: {
            stripePaymentIntentId: paymentIntentId,
            stripeCheckoutSessionId: null,
            status: "SUCCEEDED",
            originalAmount: price.amount,
            discountAmount: promoResult.discountAmount,
            amount: 0,
            currency: price.currency,
            promoCodeId: promoResult.promo?.id ?? null,
            paidAt: new Date()
          },
          create: {
            analysisId: analysis.id,
            stripePaymentIntentId: paymentIntentId,
            originalAmount: price.amount,
            discountAmount: promoResult.discountAmount,
            amount: 0,
            currency: price.currency,
            status: "SUCCEEDED",
            promoCodeId: promoResult.promo?.id ?? null,
            userId: analysis.userId,
            paidAt: new Date()
          }
        });
        if (promoResult.promo) {
          await tx.promoCode.update({
            where: { id: promoResult.promo.id },
            data: { redemptions: { increment: 1 } }
          });
        }
        return nextPayment;
      });
      if (!payment) return reply.code(409).send({ error: "This report already has a payment" });
      await recordPaymentConversionForPayment(payment.id)
        .catch((error) => app.log.error({ error, paymentId: payment.id }, "partner checkout conversion failed"));
      return {
        url: `${env.APP_ORIGIN}/report/${analysis.id}/full`,
        sessionId: payment.stripePaymentIntentId ?? payment.id,
        amount: payment.amount,
        originalAmount: payment.originalAmount ?? price.amount,
        discountAmount: payment.discountAmount,
        currency: payment.currency,
        promoCode: promoResult.promo?.code ?? null
      };
    }

    if (gateRequested) {
      if (!env.REPORT_PAYMENT_GATE_KEY || Buffer.byteLength(env.REPORT_PAYMENT_GATE_CALLBACK_SECRET ?? "", "utf8") < 32) {
        return reply.code(503).send({ error: "Payment checkout is temporarily unavailable" });
      }
      // A single persisted order also makes concurrent POSTs and upstream timeouts retry the same Gate checkout.
      const payment = existingGatePayment ?? await prisma.$transaction(async (tx) => {
        await tx.payment.createMany({
          data: {
            analysisId: analysis.id, userId: analysis.userId, viaPaymentGate: true,
              ...(isBundle && bundle ? { userId: access.session.userId, productCode: "STARTER", gateProvider: price.currency === "rub" ? "betatransfer" : "stripe", bundleName: getRequestedLocale(request) === "en" ? bundle.nameEn : bundle.nameRu,
                bundleBaseEurAmount: bundle.amountEur, bundleNavigatorMonths: bundle.navigatorMonths, bundleRepeatCredits: bundle.repeatDiagnostics } : {}),
            amount: finalAmount, originalAmount: price.amount, discountAmount: promoResult.discountAmount,
            currency: price.currency, promoCodeId: promoResult.promo?.id ?? null
          },
          skipDuplicates: true
        });
        return tx.payment.findUniqueOrThrow({ where: { analysisId: analysis.id } });
      });
      if (!payment.viaPaymentGate || payment.status !== "PENDING" || payment.productCode !== body.productCode ||
          (isBundle && payment.currency !== (body.currency ?? "eur"))) {
        return reply.code(409).send({ error: "This report already has a payment" });
      }
      let checkoutId = payment.gateCheckoutId;
      let checkoutUrl = payment.gateCheckoutUrl;
      if (!checkoutId || !checkoutUrl) {
        try {
          const checkout = await createReportGateCheckout(payment, env.REPORT_PAYMENT_GATE_KEY);
          await prisma.$transaction(async (tx) => {
            const updated = await tx.payment.updateMany({ where: { id: payment.id, gateCheckoutId: null }, data: checkout });
            if (updated.count) {
              await tx.analyticsEvent.create({ data: {
                name: "checkout_started", locale: analysis.locale, sessionId: access.session.id,
                userId: access.session.userId, analysisId: analysis.id,
                properties: { checkoutSessionId: checkout.gateCheckoutId, amount: payment.amount, flow: "payment_gate" }
              } });
            }
          });
          checkoutId = checkout.gateCheckoutId;
          checkoutUrl = checkout.gateCheckoutUrl;
        } catch {
          request.log.warn({ paymentId: payment.id }, "report payment checkout unavailable");
          return reply.code(502).send({ error: "Payment checkout is temporarily unavailable" });
        }
      }
      return {
        url: checkoutUrl, sessionId: checkoutId, amount: payment.amount,
        originalAmount: payment.originalAmount ?? payment.amount, discountAmount: payment.discountAmount, currency: payment.currency
      };
    }

    if (!stripe) return reply.code(501).send({ error: "Stripe is not configured" });

    const metadata = {
      analysisId: analysis.id,
      sessionId: analysis.sessionId,
      originalAmount: String(price.amount),
      discountAmount: String(promoResult.discountAmount),
      promoCodeId: promoResult.promo?.id ?? "",
      promoCode: promoResult.promo?.code ?? ""
    };
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      locale: getRequestedLocale(request),
      client_reference_id: analysis.id,
      success_url: `${env.APP_ORIGIN}/report/${analysis.id}/full?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_ORIGIN}/pay/${analysis.id}`,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: price.currency,
          unit_amount: finalAmount,
          product_data: {
            name: "ORKEN.LIFE PRO report"
          }
        }
      }],
      metadata,
      payment_intent_data: { metadata }
    }, expiredStripeCheckoutId ? { idempotencyKey: `orken-report-retry:${expiredStripeCheckoutId}` } : undefined);
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : `checkout_${session.id}`;
    await prisma.payment.upsert({
      where: { analysisId: analysis.id },
      update: {
        stripePaymentIntentId: paymentIntentId,
        stripeCheckoutSessionId: session.id,
        status: "PENDING",
        originalAmount: price.amount,
        discountAmount: promoResult.discountAmount,
        amount: finalAmount,
        currency: price.currency,
        promoCodeId: promoResult.promo?.id ?? null,
        paidAt: null
      },
      create: {
        analysisId: analysis.id,
        stripePaymentIntentId: paymentIntentId,
        stripeCheckoutSessionId: session.id,
        originalAmount: price.amount,
        discountAmount: promoResult.discountAmount,
        amount: finalAmount,
        currency: price.currency,
        promoCodeId: promoResult.promo?.id ?? null,
        userId: analysis.userId
      }
    });
    await prisma.analyticsEvent.create({
      data: {
        name: "checkout_started",
        locale: analysis.locale,
        sessionId: access.session.id,
        userId: access.session.userId,
        analysisId: analysis.id,
        properties: {
          checkoutSessionId: session.id,
          paymentIntentId,
          originalAmount: price.amount,
          discountAmount: promoResult.discountAmount,
          amount: finalAmount,
          promoCode: promoResult.promo?.code
        }
      }
    });
    if (!session.url) return reply.code(502).send({ error: "Stripe Checkout did not return a redirect URL" });
    return {
      url: session.url,
      sessionId: session.id,
      amount: finalAmount,
      originalAmount: price.amount,
      discountAmount: promoResult.discountAmount,
      currency: price.currency,
      promoCode: promoResult.promo?.code ?? null
    };
  });

  app.post("/api/webhooks/payment-gate", { config: { rawBody: true }, bodyLimit: 65536 }, async (request, reply) => {
    const secret = env.REPORT_PAYMENT_GATE_CALLBACK_SECRET;
    if (!secret) return reply.code(503).send({ error: "Payment callback is not configured" });
    if (!verifyReportGateCallback(request.rawBody, request.headers, secret)) {
      return reply.code(401).send({ error: "Invalid payment callback signature" });
    }
    const parsed = parseReportGateCallback(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid payment callback" });
    const event = parsed.data;
    if (!isReportGatePaid(event)) return { ok: true };
    const payment = await prisma.payment.findUnique({ where: { id: event.metadata.orken_report_order } });
    if (!payment?.viaPaymentGate) return reply.code(404).send({ error: "Payment not found" });
    if (!payment.gateCheckoutId) return reply.code(503).send({ error: "Payment checkout is not recorded yet" });
    if (payment.gateCheckoutId !== event.payment_session_id || event.amount !== payment.amount ||
        event.currency?.toLowerCase() !== payment.currency.toLowerCase() || (payment.gateProvider && payment.gateProvider !== event.provider)) {
      return reply.code(409).send({ error: "Payment callback does not match the report order" });
    }
    if (payment.productCode === "STARTER" && (event.provider !== (payment.gateProvider ?? "betatransfer") || !payment.userId)) {
      return reply.code(409).send({ error: "Bundle payment provider or owner mismatch" });
    }

    const paidAt = event.event_created_at ? new Date(event.event_created_at) : new Date();
    const confirmed = await prisma.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: "PENDING" },
        data: { status: "SUCCEEDED", paidAt, gateProvider: event.provider }
      });
      if (updated.count === 0) return false;
      if (payment.productCode === "STARTER") {
        await activateStarterBundle(tx, payment, paidAt);
      }
      if (payment.promoCodeId) {
        await tx.promoCode.update({ where: { id: payment.promoCodeId }, data: { redemptions: { increment: 1 } } });
      }
      const analysis = await tx.analysis.findUniqueOrThrow({ where: { id: payment.analysisId }, select: { locale: true, sessionId: true } });
      await tx.analyticsEvent.create({ data: {
        name: "payment_succeeded", locale: analysis.locale, sessionId: analysis.sessionId,
        userId: payment.userId, analysisId: payment.analysisId,
        properties: { checkoutSessionId: event.payment_session_id, amount: payment.amount, provider: event.provider, flow: "payment_gate" }
      } });
      return true;
    });
    if (confirmed || payment.status === "SUCCEEDED") {
      await recordPaymentConversionForPayment(payment.id);
    }
    return { ok: true };
  });

  app.post("/api/webhooks/stripe", { config: { rawBody: true } }, async (request, reply) => {
    if (!stripe || !env.STRIPE_WEBHOOK_SECRET) return reply.code(501).send({ error: "Stripe is not configured" });
    const signature = request.headers["stripe-signature"];
    if (!signature || Array.isArray(signature)) return reply.code(400).send({ error: "Missing stripe-signature" });

    let event: Stripe.Event;
    try {
      const rawBody = (request as any).rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}));
      event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid webhook";
      return reply.code(400).send(`Webhook Error: ${message}`);
    }

    if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object as Stripe.PaymentIntent;
      const payment = await prisma.$transaction(async (tx) => {
        const current = await tx.payment.findFirst({
          where: {
            OR: [
              { stripePaymentIntentId: intent.id },
              ...(intent.metadata.analysisId ? [{ analysisId: intent.metadata.analysisId }] : [])
            ]
          }
        });
        if (!current) throw new Error(`Payment record not found for PaymentIntent ${intent.id}`);
        const nextPayment = await tx.payment.update({
          where: { id: current.id },
          data: { stripePaymentIntentId: intent.id, status: "SUCCEEDED", paidAt: current.paidAt ?? new Date(event.created * 1000) }
        });
        if (current?.status !== "SUCCEEDED" && nextPayment.promoCodeId) {
          await tx.promoCode.update({
            where: { id: nextPayment.promoCodeId },
            data: { redemptions: { increment: 1 } }
          });
        }
        return nextPayment;
      });
      await prisma.analyticsEvent.create({
        data: {
          name: "payment_succeeded",
          analysisId: payment.analysisId,
          userId: payment.userId,
          properties: {
            paymentIntentId: intent.id,
            amount: payment.amount,
            originalAmount: payment.originalAmount,
            discountAmount: payment.discountAmount,
            currency: payment.currency,
            promoCodeId: payment.promoCodeId
          }
        }
      });
      await recordPaymentConversionForPayment(payment.id)
        .catch((error) => app.log.error({ error, paymentId: payment.id }, "partner payment conversion failed"));
    }
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (await handleCoachCheckoutCompleted(session, new Date(event.created * 1000))) return { received: true };
      if (session.metadata?.kind === "habit_subscription" && session.metadata.programId) {
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
        const subscription = subscriptionId && stripe ? await stripe.subscriptions.retrieve(subscriptionId) : null;
        const currentPeriodEnd = subscription && (subscription as any).current_period_end
          ? new Date(Number((subscription as any).current_period_end) * 1000)
          : null;
        await prisma.habitProgram.update({
          where: { id: session.metadata.programId },
          data: {
            subscriptionStatus: "ACTIVE",
            stripeSubscriptionId: subscriptionId ?? null,
            subscriptionCurrentPeriodEnd: currentPeriodEnd,
            subscriptionCancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end)
          }
        });
        await prisma.analyticsEvent.create({
          data: {
            name: "habit_subscription_checkout_completed",
            sessionId: session.metadata.sessionId || undefined,
            userId: session.metadata.userId || undefined,
            properties: {
              programId: session.metadata.programId,
              checkoutSessionId: session.id,
              stripeSubscriptionId: subscriptionId
            }
          }
        });
        return { received: true };
      }
      const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : undefined;
      const payment = await prisma.$transaction(async (tx) => {
        const current = await tx.payment.findFirst({
          where: {
            OR: [
              { stripeCheckoutSessionId: session.id },
              ...(session.client_reference_id ? [{ analysisId: session.client_reference_id }] : [])
            ]
          }
        });
        if (!current) throw new Error(`Payment record not found for Checkout Session ${session.id}`);
        const nextPayment = await tx.payment.update({
          where: { id: current.id },
          data: {
            ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
            stripeCheckoutSessionId: session.id,
            status: "SUCCEEDED",
            paidAt: current.paidAt ?? new Date(event.created * 1000)
          }
        });
        if (current.status !== "SUCCEEDED" && nextPayment.promoCodeId) {
          await tx.promoCode.update({
            where: { id: nextPayment.promoCodeId },
            data: { redemptions: { increment: 1 } }
          });
        }
        return nextPayment;
      });
      await prisma.analyticsEvent.create({
        data: {
          name: "checkout_completed",
          analysisId: payment.analysisId,
          userId: payment.userId,
          properties: {
            checkoutSessionId: session.id,
            paymentIntentId,
            amount: payment.amount,
            originalAmount: payment.originalAmount,
            discountAmount: payment.discountAmount,
            currency: payment.currency,
            promoCodeId: payment.promoCodeId
          }
        }
      });
      await recordPaymentConversionForPayment(payment.id)
        .catch((error) => app.log.error({ error, paymentId: payment.id }, "partner checkout conversion failed"));
    }
    if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object as Stripe.Invoice;
      if (await handleCoachInvoicePaid(invoice, new Date(event.created * 1000))) return { received: true };
      const invoiceAny = invoice as any;
      const subscriptionId = typeof invoiceAny.subscription === "string" ? invoiceAny.subscription : invoiceAny.subscription?.id;
      const subscription = subscriptionId && stripe ? await stripe.subscriptions.retrieve(subscriptionId).catch(() => null) : null;
      const userId = invoiceAny.metadata?.userId || subscription?.metadata?.userId || null;
      const customerId = typeof invoiceAny.customer === "string" ? invoiceAny.customer : invoiceAny.customer?.id ?? null;
      await recordSubscriptionInvoiceConversion({
        invoiceId: invoice.id,
        userId,
        customerId,
        amountPaidCents: Number(invoice.amount_paid ?? invoiceAny.amountPaid ?? 0),
        occurredAt: new Date((invoice.status_transitions?.paid_at ?? event.created) * 1000).toISOString()
      }).catch((error) => app.log.error({ error, invoiceId: invoice.id }, "partner subscription invoice conversion failed"));
    }
    if (event.type === "charge.refunded") {
      const charge = event.data.object as Stripe.Charge;
      const chargeAny = charge as any;
      const amount = Number(charge.amount ?? chargeAny.amount ?? 0);
      const refunded = Number(charge.amount_refunded ?? chargeAny.amount_refunded ?? 0);
      if (amount > 0 && refunded >= amount) {
        const refundId = chargeAny.refunds?.data?.[0]?.id ?? event.id;
        const reason = `Stripe refund ${refundId}`;
        const invoiceId = typeof chargeAny.invoice === "string" ? chargeAny.invoice : chargeAny.invoice?.id;
        const paymentIntentId = typeof chargeAny.payment_intent === "string" ? chargeAny.payment_intent : chargeAny.payment_intent?.id;

        if (await handleCoachRefund({ paymentIntentId, invoiceId, refundId, reason })) return { received: true };

        if (invoiceId) {
          const invoice = stripe ? await stripe.invoices.retrieve(invoiceId).catch(() => null) : null;
          const invoiceAny = invoice as any;
          const subscriptionId = typeof invoiceAny?.subscription === "string" ? invoiceAny.subscription : invoiceAny?.subscription?.id;
          const subscription = subscriptionId && stripe ? await stripe.subscriptions.retrieve(subscriptionId).catch(() => null) : null;
          const userId = invoiceAny?.metadata?.userId || subscription?.metadata?.userId || null;
          const customerId = typeof invoiceAny?.customer === "string" ? invoiceAny.customer : invoiceAny?.customer?.id ?? null;
          await recordSubscriptionInvoiceConversionReversal({
            invoiceId,
            refundId,
            reason,
            userId,
            customerId
          }).catch((error) => app.log.error({ error, invoiceId, refundId }, "partner subscription invoice reversal failed"));
        }

        if (paymentIntentId) {
          await prisma.coachServiceOrder.updateMany({
            where: { stripePaymentIntentId: paymentIntentId },
            data: { status: "REFUNDED", refundedAt: new Date() }
          }).catch(() => undefined);
          const payment = await prisma.payment.findFirst({ where: { stripePaymentIntentId: paymentIntentId } });
          if (payment) {
            await prisma.payment.update({ where: { id: payment.id }, data: { status: "REFUNDED" } }).catch(() => undefined);
            await recordPaymentConversionReversalForPayment({
              paymentId: payment.id,
              refundId,
              reason
            }).catch((error) => app.log.error({ error, paymentId: payment.id, refundId }, "partner payment conversion reversal failed"));
          }
        }
      }
    }
    if (event.type === "payment_intent.payment_failed") {
      const intent = event.data.object as Stripe.PaymentIntent;
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            { stripePaymentIntentId: intent.id },
            ...(intent.metadata.analysisId ? [{ analysisId: intent.metadata.analysisId }] : [])
          ]
        }
      });
      if (payment) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { stripePaymentIntentId: intent.id, status: "FAILED" }
        });
      }
    }
    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      if (await handleCoachSubscriptionLifecycle(subscription, event.type === "customer.subscription.deleted")) return { received: true };
      const programId = subscription.metadata?.programId;
      const stripeSubscriptionId = subscription.id;
      const currentPeriodEnd = (subscription as any).current_period_end
        ? new Date(Number((subscription as any).current_period_end) * 1000)
        : null;
      const status = event.type === "customer.subscription.deleted"
        ? "CANCELLED"
        : subscription.pause_collection
          ? "PAUSED"
          : subscription.cancel_at_period_end
            ? "CANCEL_AT_PERIOD_END"
            : subscription.status === "active" || subscription.status === "trialing"
              ? "ACTIVE"
              : subscription.status.toUpperCase();
      const where = programId
        ? { id: programId }
        : { stripeSubscriptionId };
      await prisma.habitProgram.update({
        where,
        data: {
          stripeSubscriptionId,
          subscriptionStatus: status,
          subscriptionCurrentPeriodEnd: currentPeriodEnd,
          subscriptionCancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end)
        }
      }).catch(() => undefined);
    }
    return { received: true };
  });
}
