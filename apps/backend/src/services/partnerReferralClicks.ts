import { env } from "../env.js";
import { getPartnerCoreAdminSnapshot, normalizeReferralCode } from "./partnerCore.js";

const trackerOrigin = "https://affilate.enchantstartup.com";
const cacheMs = 60_000;

export function createPartnerReferralClickTracker(
  load = () => getPartnerCoreAdminSnapshot("orken-referral-clicks", AbortSignal.timeout(6000)),
  request: typeof fetch = (input, init) => fetch(input, init)
) {
  let codes: { loadedAt: number; values: Set<string> } | undefined;
  let refreshing: Promise<Set<string>> | undefined;
  const seen = new Map<string, number>();

  async function activeCodes(code: string) {
    if (codes) {
      const age = Date.now() - codes.loadedAt;
      if (age < 3000 || (age < cacheMs && codes.values.has(code))) return codes.values;
    }
    refreshing ??= load().then((snapshot) => {
      const projectId = snapshot.project?.id;
      if (projectId !== "orken" && projectId !== env.PARTNER_CORE_PROJECT_ID) return new Set<string>();
      const programs = new Set(snapshot.programs
        .filter(program => program.status === "published" && (program.project_id ?? program.projectId) === projectId)
        .map(program => program.id));
      const values = new Set(snapshot.referralLinks.flatMap(link => {
        const code = normalizeReferralCode(link.code);
        const programId = link.program_id ?? link.programId;
        return code && link.status === "active" && programs.has(programId) && (link.project_id ?? link.projectId) === projectId ? [code] : [];
      }));
      codes = { values, loadedAt: Date.now() };
      return values;
    }).finally(() => { refreshing = undefined; });
    return refreshing;
  }

  return async (code: string, clickId: string) => {
    if (!(await activeCodes(code)).has(code)) return;
    const now = Date.now();
    for (const [id, expiresAt] of seen) {
      if (expiresAt > now) break;
      seen.delete(id);
    }
    if (seen.has(clickId) || seen.size >= 4096) return;
    seen.set(clickId, now + 5 * cacheMs);

    // The existing Core redirect is the authoritative counter. Never follow it,
    // or forward browser data, credentials, or any caller-supplied destination.
    const response = await request(new URL(`/go/${encodeURIComponent(code)}`, trackerOrigin), {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(5000)
    });
    if (response.status === 404) return;
    const location = response.headers.get("location");
    if (response.status !== 302 || !location || new URL(location).origin !== new URL(env.APP_ORIGIN).origin) {
      throw new Error("Partner click tracker unavailable");
    }
  };
}

export const recordPartnerReferralClick = createPartnerReferralClickTracker();
