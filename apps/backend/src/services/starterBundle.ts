import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export const STARTER_BUNDLE_KEY = "starter_bundle";
export const starterBundleSchema = z.object({
  enabled: z.boolean(), nameRu: z.string().trim().min(1).max(100), nameEn: z.string().trim().min(1).max(100),
  amountEur: z.number().int().min(100).max(1000000),
  amountRub: z.number().int().min(100).max(100000000),
  navigatorMonths: z.number().int().min(1).max(24),
  repeatDiagnostics: z.number().int().min(0).max(20)
}).strict();
export const defaultStarterBundle = {
  enabled: true, nameRu: "Пакет ORKEN", nameEn: "ORKEN bundle", amountEur: 1200, amountRub: 100000,
  navigatorMonths: 3, repeatDiagnostics: 1
};

export async function getStarterBundleConfig() {
  const row = await prisma.appSetting.findUnique({ where: { key: STARTER_BUNDLE_KEY } });
  if (!row) return defaultStarterBundle;
  const parsed = starterBundleSchema.safeParse(row.value);
  return parsed.success ? parsed.data : { ...defaultStarterBundle, enabled: false };
}

export function addCalendarMonths(date: Date, months: number) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export async function getStarterBundleAccess(userId: string | null, now = new Date()) {
  if (!userId) return { authenticated: false, accessEndsAt: null, remainingDiagnostics: 0 };
  const orders = await prisma.payment.findMany({
    where: { userId, productCode: "STARTER", status: "SUCCEEDED", bundleAccessEndsAt: { gt: now } },
    select: { bundleAccessEndsAt: true, bundleRepeatCredits: true, bundleRepeatUsed: true }
  });
  return {
    authenticated: true,
    accessEndsAt: orders.map(o => o.bundleAccessEndsAt!.toISOString()).sort().at(-1) ?? null,
    remainingDiagnostics: orders.reduce((total, o) => total + Math.max(0, o.bundleRepeatCredits - o.bundleRepeatUsed), 0)
  };
}

export async function activateStarterBundle(tx: Prisma.TransactionClient, payment: { id: string; bundleNavigatorMonths: number }, paidAt: Date) {
  await tx.payment.update({ where: { id: payment.id }, data: { bundleAccessEndsAt: addCalendarMonths(paidAt, payment.bundleNavigatorMonths) } });
}

export async function claimStarterReport(userId: string, analysisId: string, now = new Date()) {
  return prisma.$transaction(async tx => {
    const analysis = await tx.analysis.findFirst({ where: { id: analysisId, userId, status: "DONE" }, include: { payment: true } });
    if (!analysis) throw new Error("Analysis not ready");
    if (analysis.payment?.status === "SUCCEEDED") return { claimed: false };
    // Never overwrite an unresolved external checkout: it can still settle.
    if (analysis.payment) throw new Error("Resolve the existing payment before using a bundle credit");
    const orders = await tx.payment.findMany({
      where: { userId, productCode: "STARTER", status: "SUCCEEDED", bundleAccessEndsAt: { gt: now } },
      orderBy: { bundleAccessEndsAt: "asc" }
    });
    const order = orders.find(p => p.bundleRepeatUsed < p.bundleRepeatCredits);
    if (!order) throw new Error("No included diagnostics available");
    const reserved = await tx.payment.updateMany({
      where: { id: order.id, status: "SUCCEEDED", bundleRepeatUsed: order.bundleRepeatUsed, bundleAccessEndsAt: { gt: now } },
      data: { bundleRepeatUsed: { increment: 1 } }
    });
    if (!reserved.count) throw new Error("Bundle credit changed; retry the request");
    await tx.payment.create({ data: {
      analysisId, userId, productCode: "BUNDLE_CREDIT", sourceBundlePaymentId: order.id,
      amount: 0, originalAmount: 0, currency: order.currency, status: "SUCCEEDED", paidAt: now
    } });
    return { claimed: true };
  }, { isolationLevel: "Serializable" });
}
