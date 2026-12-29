import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import sensible from "@fastify/sensible";
import rawBody from "fastify-raw-body";
import { env } from "./env.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { analysisRoutes } from "./routes/analyses.js";
import { contentRoutes } from "./routes/content.js";
import { coachRoutes } from "./routes/coaches.js";
import { coachWorkspaceRoutes, runCoachCalendlyReconciliation } from "./routes/coachWorkspace.js";
import { docsRoutes } from "./routes/docs.js";
import { demoRoutes } from "./routes/demo.js";
import { eventRoutes } from "./routes/events.js";
import { webTrafficRoutes } from "./routes/webTraffic.js";
import { cleanupWebTraffic } from "./services/webTraffic.js";
import { habitsRoutes } from "./routes/habits.js";
import { meRoutes } from "./routes/me.js";
import { partnerRoutes } from "./routes/partners.js";
import { paymentRoutes } from "./routes/payments.js";
import { telegramRoutes } from "./routes/telegram.js";
import { telegramCommunityRoutes } from "./routes/telegramCommunity.js";
import { runCoachCommerceMaintenance } from "./services/coachCommerce.js";
import { sendPendingWelcomeEmails } from "./services/accountEmail.js";
import { connectCoachJournalRelay } from "./services/coachJournalEvents.js";
import { redis } from "./lib/queue.js";

const app = Fastify({
  logger: true,
  bodyLimit: 10 * 1024 * 1024,
});
const disconnectCoachJournalRelay = connectCoachJournalRelay(redis);
app.addHook("onClose", async () => { disconnectCoachJournalRelay(); });

await app.register(cors, {
  origin: [env.APP_ORIGIN, ...(env.PARTNER_PORTAL_ORIGIN ? [env.PARTNER_PORTAL_ORIGIN] : [])],
  credentials: true
});
await app.register(helmet);
await app.register(cookie);
await app.register(rawBody, {
  field: "rawBody",
  global: false,
  encoding: false,
  runFirst: true
});
await app.register(sensible);
await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });

app.addContentTypeParser([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/octet-stream"
], {
  parseAs: "buffer",
  bodyLimit: 10 * 1024 * 1024
}, (_request, body, done) => {
  done(null, body);
});

await app.register(authRoutes);
await app.register(contentRoutes);
await app.register(coachRoutes);
await app.register(coachWorkspaceRoutes);
await app.register(docsRoutes);
await app.register(demoRoutes);
await app.register(analysisRoutes);
await app.register(paymentRoutes);
await app.register(eventRoutes);
await app.register(webTrafficRoutes);
await app.register(habitsRoutes);
await app.register(meRoutes);
await app.register(partnerRoutes);
await app.register(adminRoutes);
await app.register(telegramRoutes);
await app.register(telegramCommunityRoutes);

app.get("/health", async () => ({ ok: true }));

const coachMaintenanceTimer = setInterval(() => {
  void Promise.all([
    runCoachCommerceMaintenance(),
    runCoachCalendlyReconciliation()
  ]).catch((error) => app.log.error({ error }, "coach platform maintenance failed"));
}, 30 * 60 * 1000);
coachMaintenanceTimer.unref();
const welcomeEmailTimer = setInterval(() => {
  void sendPendingWelcomeEmails().catch(() => app.log.warn("welcome_email_retry_failed"));
}, 60 * 1000);
welcomeEmailTimer.unref();

const trafficCleanupTimer = setInterval(() => {
  void cleanupWebTraffic().catch(() => app.log.warn("Web traffic retention cleanup failed"));
}, 6 * 60 * 60 * 1000);
trafficCleanupTimer.unref();

await app.listen({ port: env.PORT, host: "0.0.0.0" });
