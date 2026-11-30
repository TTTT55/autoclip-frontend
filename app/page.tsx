"use client";

import { FormEvent, useState } from "react";

type CampaignInspection = {
  provider: "whop" | "generic";
  campaign_url: string;
  title: string | null;
  brief: string | null;
  authorized_source_urls: string[];
  inspection_status: string;
  access_note: string;
  next_steps: string[];
};

type Clip = {
  start: number;
  end: number;
  score: number;
  title: string;
  hook: string;
  reason: string;
  transcript: string;
  file?: string;
};

type ClipJob = {
  id: string;
  status: string;
  progress: number;
  stage: string;
  error?: string | null;
  clips: Clip[];
};

type CopyDraft = {
  caption: string;
  hashtags: string[];
  description: string;
  note: string;
};

const API_BASE = (process.env.NEXT_PUBLIC_AUTOCLIP_API_URL || "").trim().replace(/\/$/, "");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function Home() {
  const [apiKey, setApiKey] = useState("");
  const [campaignUrl, setCampaignUrl] = useState("");
  const [campaignTitle, setCampaignTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [sourceUrls, setSourceUrls] = useState("");
  const [inspection, setInspection] = useState<CampaignInspection | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [campaignLoading, setCampaignLoading] = useState(false);

  const [job, setJob] = useState<ClipJob | null>(null);
  const [jobLoading, setJobLoading] = useState(false);
  const [jobError, setJobError] = useState("");
  const [copyDrafts, setCopyDrafts] = useState<Record<number, CopyDraft>>({});
  const [copyLoading, setCopyLoading] = useState<number | null>(null);
  const [copyErrors, setCopyErrors] = useState<Record<number, string>>({});
  const [maxClips, setMaxClips] = useState(5);
  const [aspectRatio, setAspectRatio] = useState("9:16");

  const [videoUrl, setVideoUrl] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [clipStatus, setClipStatus] = useState("");
  const [downloadLink, setDownloadLink] = useState("");
  const [clipLoading, setClipLoading] = useState(false);

  const authorizedSources = sourceUrls.split("\n").map((item) => item.trim()).filter(Boolean);

  async function inspectCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCampaignError("");
    setInspection(null);
    setJob(null);
    setCopyDrafts({});
    setCampaignLoading(true);
    try {
      if (!API_BASE) {
        throw new Error("AutoClip backend URL is not configured. Set NEXT_PUBLIC_AUTOCLIP_API_URL in your frontend hosting environment to your deployed backend URL, then redeploy.");
      }
      const health = await fetch(`${API_BASE}/health`, { method: "GET", cache: "no-store" });
      if (!health.ok) {
        throw new Error(`AutoClip backend responded with HTTP ${health.status}. Check the backend deployment and API URL.`);
      }
      const response = await fetch(`${API_BASE}/campaigns/inspect`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
        body: JSON.stringify({
          url: campaignUrl,
          title: campaignTitle || null,
          brief: brief || null,
          authorized_source_urls: authorizedSources,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const detail = payload?.detail;
        throw new Error(typeof detail === "string" ? detail : "Could not inspect this campaign URL.");
      }
      setInspection(payload as CampaignInspection);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown network error.";
      const isBrowserNetworkError = error instanceof TypeError;
      setCampaignError(
        isBrowserNetworkError
          ? `Could not reach the AutoClip backend at ${API_BASE || "(API URL not configured)"}. This usually means the backend URL is missing/incorrect, the API is offline, or its CORS configuration does not allow this frontend domain. Check NEXT_PUBLIC_AUTOCLIP_API_URL and AUTOCLIP_CORS_ORIGINS.`
          : message
      );
    } finally {
      setCampaignLoading(false);
    }
  }

  async function generateCampaignClips() {
    setJobError("");
    setJob(null);
    setCopyDrafts({});
    setJobLoading(true);
    const sourceUrl = authorizedSources[0];
    const source = /drive\.google\.com|docs\.google\.com/i.test(sourceUrl) ? "drive" : "youtube";
    try {
      const response = await fetch(`${API_BASE}/ai/clip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source,
          url: sourceUrl,
          max_clips: maxClips,
          aspect_ratio: aspectRatio,
          caption_style: "word_pop",
          min_duration: 20,
          max_duration: 60,
          campaign_url: campaignUrl,
          campaign_title: campaignTitle || null,
          campaign_brief: brief,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const detail = payload?.detail;
        throw new Error(typeof detail === "string" ? detail : "Could not start the clipping job.");
      }

      const jobId = String(payload.job_id);
      let latest: ClipJob | null = null;
      for (let attempt = 0; attempt < 1800; attempt += 1) {
        await wait(3000);
        const statusResponse = await fetch(`${API_BASE}/ai/clip/${encodeURIComponent(jobId)}`, { cache: "no-store", headers: { "X-API-Key": apiKey } });
        if (!statusResponse.ok) throw new Error("Lost connection while checking job progress.");
        latest = (await statusResponse.json()) as ClipJob;
        setJob(latest);
        if (["complete", "error", "interrupted"].includes(latest.status)) break;
      }
      if (!latest) throw new Error("The job did not return a status.");
      if (latest.status === "error" || latest.status === "interrupted") {
        throw new Error(latest.error || "The clipping job did not complete.");
      }
      if (latest.status !== "complete") throw new Error("The job is taking longer than expected. You can refresh and check its status using the job ID.");
    } catch (error) {
      setJobError(error instanceof Error ? error.message : "Campaign clipping failed.");
    } finally {
      setJobLoading(false);
    }
  }

  async function generateCopy(index: number, clip: Clip) {
    setCopyLoading(index);
    setCopyErrors((current) => ({ ...current, [index]: "" }));
    try {
      const response = await fetch(`${API_BASE}/campaigns/publishing-copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaign_title: campaignTitle || null,
          campaign_brief: brief,
          clip_title: clip.title,
          hook: clip.hook,
          transcript: clip.transcript,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.detail || "Could not generate publishing copy.");
      setCopyDrafts((current) => ({ ...current, [index]: payload as CopyDraft }));
    } catch (error) {
      setCopyErrors((current) => ({ ...current, [index]: error instanceof Error ? error.message : "Copy generation failed." }));
    } finally {
      setCopyLoading(null);
    }
  }

  async function clipVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClipStatus("");
    setDownloadLink("");
    setClipLoading(true);
    try {
      const query = new URLSearchParams({ source: "youtube", url: videoUrl, start, end });
      const response = await fetch(`${API_BASE}/clip?${query.toString()}`, { method: "POST", headers: { "X-API-Key": apiKey } });
      if (!response.ok) throw new Error("The clipping request failed.");
      const data = await response.json();
      setClipStatus("Your clip is ready.");
      setDownloadLink(`${API_BASE}/download?${new URLSearchParams({ file: data.file }).toString()}`);
    } catch (error) {
      setClipStatus(error instanceof Error ? error.message : "Error while clipping.");
    } finally {
      setClipLoading(false);
    }
  }

  return (
    <main className="min-h-screen px-5 py-10 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-10 flex flex-col gap-5 border-b border-white/10 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-xs font-medium text-violet-200"><span className="h-1.5 w-1.5 rounded-full bg-violet-300" />AI VIDEO WORKSPACE</div>
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">AutoClip<span className="text-violet-300">.</span></h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">Turn campaign briefs and authorized footage into a focused short-form editing workflow.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-400">
            <div className="text-xs uppercase tracking-wider text-slate-500">Workspace status</div>
            <div className="mt-1 flex items-center gap-2 text-slate-200"><span className="h-2 w-2 rounded-full bg-emerald-400" />API URL configured</div>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="panel">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div><p className="eyebrow">01 / CAMPAIGN INTAKE</p><h2 className="mt-2 text-2xl font-semibold text-white">Start with a campaign</h2><p className="mt-2 text-sm leading-6 text-slate-400">Add a campaign link, its rules, and source material you are authorized to use.</p></div>
              <div className="icon-tile">✳</div>
            </div>
                        <form onSubmit={inspectCampaign} className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-slate-400">
                API endpoint: <span className="break-all text-slate-300">{API_BASE || "Not configured — set NEXT_PUBLIC_AUTOCLIP_API_URL"}</span>
              </div>
              <div className="space-y-2">
                <label className="field-label" htmlFor="api-key">Private backend API key</label>
                <input id="api-key" className="field" type="password" autoComplete="off" placeholder="Paste the key configured on your VPS" value={apiKey} onChange={(event) => setApiKey(event.target.value)} />
                <p className="text-xs leading-5 text-slate-500">Kept in this page&apos;s memory only; it is not saved to Vercel or browser storage. Required to use your private backend.</p>
              </div>
              <div className="space-y-2"><label className="field-label" htmlFor="campaign-url">Campaign URL <span className="text-violet-300">*</span></label><input id="campaign-url" className="field" type="url" required placeholder="https://whop.com/…" value={campaignUrl} onChange={(event) => setCampaignUrl(event.target.value)} /></div>
              <div className="space-y-2"><label className="field-label" htmlFor="campaign-title">Campaign name <span className="font-normal text-slate-500">optional</span></label><input id="campaign-title" className="field" placeholder="e.g. Creator campaign — November" value={campaignTitle} onChange={(event) => setCampaignTitle(event.target.value)} /></div>
              <div className="space-y-2"><label className="field-label" htmlFor="campaign-brief">Campaign brief and rules <span className="font-normal text-slate-500">required for campaign-aware clipping</span></label><textarea id="campaign-brief" className="field min-h-32 resize-y" placeholder="Paste deliverables, hooks, required mentions, prohibited claims, video length, and other campaign rules…" value={brief} onChange={(event) => setBrief(event.target.value)} /></div>
              <div className="space-y-2"><label className="field-label" htmlFor="source-urls">Authorized source video links <span className="font-normal text-slate-500">one URL per line</span></label><textarea id="source-urls" className="field min-h-24 resize-y" placeholder="https://…&#10;https://…" value={sourceUrls} onChange={(event) => setSourceUrls(event.target.value)} /></div>
              <button className="primary-button w-full sm:w-auto" type="submit" disabled={campaignLoading || !campaignUrl.trim() || !apiKey.trim()}>{campaignLoading ? "Checking campaign…" : "Review campaign details"} <span aria-hidden="true">↗</span></button>
              {campaignError && <p role="alert" className="text-sm text-rose-300">{campaignError}</p>}
            </form>

            {inspection && (
              <div className="mt-7 rounded-2xl border border-violet-300/20 bg-violet-300/[0.06] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">INTAKE RESULT</p><h3 className="mt-1 text-lg font-semibold text-white">{inspection.title || campaignTitle || "Campaign reference"}</h3></div><span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-violet-100">{inspection.provider === "whop" ? "Whop detected" : "Manual campaign"}</span></div>
                <p className="mt-4 text-sm leading-6 text-slate-300">{inspection.access_note}</p>
                <ol className="mt-4 space-y-2">{inspection.next_steps.map((step, index) => <li key={step} className="flex gap-3 text-sm leading-5 text-slate-300"><span className="text-violet-300">0{index + 1}</span><span>{step}</span></li>)}</ol>
                <p className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-500">Status: {inspection.inspection_status.replaceAll("_", " ")} · Campaign details are supplied by you; this does not import private platform data.</p>

                <div className="mt-5 border-t border-white/10 pt-5">
                  <p className="eyebrow">02 / GENERATE CLIPS</p>
                  <h3 className="mt-2 text-lg font-semibold text-white">Find campaign-relevant moments</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-400">The AI ranks transcript segments against your campaign brief, then renders the selected clips.</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr]">
                    <div className="space-y-2"><label className="field-label" htmlFor="clip-count">Number of clips</label><select id="clip-count" className="field" value={maxClips} onChange={(event) => setMaxClips(Number(event.target.value))}><option value={3}>3 clips</option><option value={5}>5 clips</option><option value={8}>8 clips</option><option value={10}>10 clips</option></select></div>
                    <div className="space-y-2"><label className="field-label" htmlFor="aspect-ratio">Output format</label><select id="aspect-ratio" className="field" value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value)}><option value="9:16">9:16 · Shorts / Reels / TikTok</option><option value="1:1">1:1 · Square</option><option value="16:9">16:9 · Landscape</option></select></div>
                  </div>
                  {!authorizedSources.length && <p className="mt-3 text-xs text-amber-200">Add at least one authorized source video URL above to enable generation.</p>}
                  {!brief.trim() && <p className="mt-2 text-xs text-amber-200">Add the campaign brief and rules before generating.</p>}
                  <button className="primary-button mt-4 w-full sm:w-auto" type="button" onClick={generateCampaignClips} disabled={jobLoading || !authorizedSources.length || !brief.trim()}>{jobLoading ? "Processing campaign…" : "Generate campaign clips"} <span aria-hidden="true">✦</span></button>
                  {jobLoading && job && <div className="mt-4"><div className="mb-2 flex justify-between text-xs text-slate-400"><span>{job.stage}</span><span>{job.progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-400 transition-all" style={{ width: `${job.progress}%` }} /></div><p className="mt-2 text-xs text-slate-500">Job {job.id}</p></div>}
                  {jobError && <p role="alert" className="mt-3 text-sm text-rose-300">{jobError}</p>}
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-6">
            <div className="panel"><p className="eyebrow">WORKFLOW</p><h2 className="mt-2 text-xl font-semibold text-white">From brief to publish-ready</h2><div className="mt-6 space-y-5">
              {[
                ["01", "Campaign intake", "Capture requirements, source links, and restrictions."],
                ["02", "Moment selection", "Rank transcript moments against the campaign brief."],
                ["03", "Clip production", "Reframe, caption, and render vertical edits."],
                ["04", "Review & publish", "Edit captions and descriptions before posting manually."],
              ].map(([number, title, description], index) => <div className="flex gap-4" key={number}><div className={`step-number ${index === 0 ? "step-active" : ""}`}>{number}</div><div><h3 className="text-sm font-medium text-slate-200">{title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p></div></div>)}
            </div><div className="mt-6 rounded-xl border border-amber-200/15 bg-amber-200/[0.05] p-4 text-xs leading-5 text-amber-100/80">Whop and other campaign integrations will use verified official APIs and only the permissions granted to your account.</div></div>
            <div className="panel"><p className="eyebrow">SUPPORTED TODAY</p><div className="mt-4 grid grid-cols-2 gap-3"><div className="mini-stat"><strong>9:16</strong><span>Vertical format</span></div><div className="mini-stat"><strong>AI</strong><span>Campaign-aware selection</span></div><div className="mini-stat"><strong>CAPTIONS</strong><span>Animated subtitles</span></div><div className="mini-stat"><strong>MP4</strong><span>Clip export</span></div></div></div>
          </aside>
        </section>

        {job?.status === "complete" && job.clips.length > 0 && (
          <section className="panel mt-6">
            <p className="eyebrow">03 / CLIP REVIEW</p><h2 className="mt-2 text-2xl font-semibold text-white">Your campaign clips</h2><p className="mt-1 text-sm text-slate-400">Review each edit, then generate an editable caption and hashtags.</p>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {job.clips.map((clip, index) => {
                const draft = copyDrafts[index];
                const videoLink = clip.file ? `${API_BASE}/download?${new URLSearchParams({ file: clip.file }).toString()}` : "";
                return <article className="rounded-2xl border border-white/10 bg-black/20 p-4" key={`${clip.start}-${clip.end}-${index}`}>
                  <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-white">{clip.title}</h3><p className="mt-1 text-xs text-slate-500">{Math.round(clip.start)}s – {Math.round(clip.end)}s · Score {clip.score}/100</p></div><span className="rounded-lg bg-violet-300/10 px-2 py-1 text-xs text-violet-200">Clip {index + 1}</span></div>
                  {videoLink && <video className="mt-4 max-h-[420px] w-full rounded-xl bg-black" controls preload="metadata" src={videoLink} />}
                  <p className="mt-3 text-sm leading-6 text-slate-300">{clip.hook}</p><p className="mt-2 text-xs leading-5 text-slate-500">{clip.reason}</p>
                  {videoLink && <a className="mt-3 inline-block text-sm text-violet-300 underline underline-offset-4" href={videoLink}>Download MP4 ↗</a>}
                  <button type="button" className="secondary-button mt-4 w-full" onClick={() => generateCopy(index, clip)} disabled={copyLoading === index}>{copyLoading === index ? "Drafting copy…" : draft ? "Regenerate publishing copy" : "Generate caption & hashtags"}</button>
                  {copyErrors[index] && <p role="alert" className="mt-2 text-xs text-rose-300">{copyErrors[index]}</p>}
                  {draft && <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                    <div className="space-y-2"><label className="field-label" htmlFor={`caption-${index}`}>Editable caption</label><textarea id={`caption-${index}`} className="field min-h-24 resize-y" value={draft.caption} onChange={(event) => setCopyDrafts((current) => ({ ...current, [index]: { ...draft, caption: event.target.value } }))} /></div>
                    <div className="space-y-2"><label className="field-label" htmlFor={`hashtags-${index}`}>Hashtags</label><textarea id={`hashtags-${index}`} className="field min-h-16 resize-y" value={draft.hashtags.join(" ")} onChange={(event) => setCopyDrafts((current) => ({ ...current, [index]: { ...draft, hashtags: event.target.value.split(/\s+/).filter(Boolean) } }))} /></div>
                    <div className="space-y-2"><label className="field-label" htmlFor={`description-${index}`}>Description</label><textarea id={`description-${index}`} className="field min-h-20 resize-y" value={draft.description} onChange={(event) => setCopyDrafts((current) => ({ ...current, [index]: { ...draft, description: event.target.value } }))} /></div>
                    <button type="button" className="secondary-button w-full" onClick={() => navigator.clipboard.writeText([draft.caption, draft.hashtags.join(" "), draft.description].filter(Boolean).join("\n\n"))}>Copy publishing text</button>
                    <p className="text-xs leading-5 text-amber-200/80">{draft.note}</p>
                  </div>}
                </article>;
              })}
            </div>
          </section>
        )}

        <section className="panel mt-6">
          <div className="mb-5"><p className="eyebrow">QUICK TOOL</p><h2 className="mt-2 text-xl font-semibold text-white">Manual video clipper</h2><p className="mt-1 text-sm text-slate-400">The existing timestamp-based YouTube clip workflow remains available.</p></div>
          <form onSubmit={clipVideo} className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto]">
            <input aria-label="YouTube video URL" className="field" type="url" required placeholder="YouTube video URL" value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} />
            <input aria-label="Start time" className="field" required placeholder="Start (00:10)" value={start} onChange={(event) => setStart(event.target.value)} />
            <input aria-label="End time" className="field" required placeholder="End (00:30)" value={end} onChange={(event) => setEnd(event.target.value)} />
            <button className="secondary-button" type="submit" disabled={clipLoading}>{clipLoading ? "Clipping…" : "Create clip"}</button>
          </form>
          {(clipStatus || downloadLink) && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-slate-300">{clipStatus}</span>{downloadLink && <a className="text-violet-300 underline underline-offset-4" href={downloadLink}>Download MP4 ↗</a>}</div>}
        </section>
        <footer className="py-8 text-center text-xs text-slate-600">AutoClip · Campaign-aware editing workspace</footer>
      </div>
    </main>
  );
}
