# Alma Job premium pilot (V3)

V3 is pinned on creation through the existing `Analysis.reportFormatVersion`. It
has its own generator, payload and web/print view. No migration or backfill is
needed. Report access still uses the normal ownership and payment checks.

## Regular Premium (V4)

The regular ORKEN report uses the same validated career roadmap with ORKEN
branding and a separate pinned format, V4. It includes five roles from the
catalog with reasons and practical checks, two or three risks, and a four-week
table. Prompt revision 4 gives all five roles a typical task, a question to
verify, a practical risk and an observable outcome. Suggested lengths guide
the model but do not invalidate or truncate role descriptions. From prompt
revision 5, this also applies to the summary, Ikigai, risks, plan and final
decision. Saved V4 revision 3 reports retain their original two detailed roles. No fit
percentages, automatic trial, new prices or payment changes.

V4 prompt revision 6 treats transcript themes and clearly visible
activity-related equipment as career context, not proof of skills. Validated
recording metrics and photo presentation can inform communication exercises.
The career completion receives structured photo observations, not the image.
New V4 roles have no quotes; saved V4 and V3 quotes remain intact. The free
report defaults (revision 9) also ask for a new finding and an immediate test
instead of retelling the transcript.

Deploy all services first, then select **V4: ORKEN Premium** in Report format
(`report_format_mode=premium`). This setting affects only new analyses.
Do not rewrite existing records. V1/V2 and the V3 admin/pilot paths still work.
To stop issuing V4 while keeping existing V4 results accessible, select the
previous setting without downgrading the running reader.

## Classic premium (V1)

New V1 reports keep the classic page, Ikigai, voice and face sections. Only
roles, risks and the 30-day plan are replaced when the worker saves validated
`classic_career` sections. A legacy V1 report lacks that property and keeps
its original layout. V2 previews and saved V3/V4 reports are unaffected.
A failed structured completion uses the existing classic directions pipeline
so the diagnostic can still finish. The upgraded V1 generates the free,
diagnostic and career segments in order and repairs JSON through the async
gateway when enabled, rather than adding synchronous requests under load.

The admin setting `report_classic_model` accepts
`{"model":"MiniMax-M3","activeFrom":"<UTC ISO timestamp>"}`, the same object
with `"gpt-6-luna"`, or `null`.
When set, only V1 diagnostics created at or after the cutoff use the selected
primary model for free and premium generation and JSON repair. The other
approved model is used once for a failed section on eligible errors. API Gate
may route requests between these two models; other responses are rejected.
Completion telemetry records the requested and actual models for each section.
The global chat model, audio
transcription, Telegram, V2/V3/V4 generation and existing reports are unchanged.
Use `null` to stop the override without redeploying.

## Enable or preview

1. Deploy the contracts, backend, worker and frontend together. Leave
   `ALMA_JOB_PUBLIC_PILOT_ENABLED=false` (the default) for admin-only preview.
2. In **Admin > AI > Report format > V3: Alma Job pilot**, use **Try V3
   diagnostic** from the same tab. Complete the diagnosis and unlock it using
   the existing test promo flow. The preview requires a verified admin session.
3. Use a dedicated Alma Job referral link from Partner Core. Put its `ref`
   code, not the URL, into the pilot setting. After accepting the two preview reports, set
   `ALMA_JOB_PUBLIC_PILOT_ENABLED=true` on the backend, recreate it and verify
   the public cohort in a clean browser. Then share the link with the partner.
   The referral in this tab is consumed when a new analysis
   is created; the normal stored attribution for signups and payments is not
   changed. V3 is not a new Partner Core product or commission rule.
4. Empty the field and save to turn off V3 for new visitors. Pinned analyses,
   V3 reports already issued, and the global V1/V2 setting are unaffected.

## Acceptance

- Open a matching referral and a normal link in separate browser contexts.
  Complete new diagnostics and verify they show V3 and the existing format
  respectively, with no change to earlier purchased reports.
- Test clear career history, a specific hobby, and minimal relevant evidence.
  V3 revision 3 requires five distinct catalog entries. The first two include a
  typical task, something to verify, a distinct practical risk and an observable success criterion; the
  other three stay brief. Four structured weeks lead to one deliverable for the
  first role, backed by an Ikigai map and two or three risks. Personal quotes
  must be present in input; a role without a direct quote is exploratory.
  Titles come from the server catalog. No public catalog URLs or fit scores.
- V3 opens with recording and portrait presentation, before the career
  sections. A portrait request can only return framing, lighting and visibility
  observations; an inconclusive request is omitted without blocking the
  report. The career generator never receives the image or photo observations.
  Saved revisions 1 and 2 remain readable without regeneration; missing
  observations and role risks are not fabricated.
- Test RU and EN. The premium generator uses the story and any explicit
  answers; it does not infer suitability from appearance or voice acoustics.
  The diagram can select each zone, with all zones included in print. The
  optional recording section uses only usable server measurements, including
  transcript-based speaking pace when recording quality permits; unavailable
  metrics are omitted. Generated prose
  follows the analysis locale; original quotes are not rewritten.
- Save a PDF using the report button. Check that the summary, all five
  roles, all four weeks and the final decision are present; that the
  desktop table prints on A4 even after viewing the mobile layout; and
  that there is no app navigation, blank cover, or trailing blank page.
