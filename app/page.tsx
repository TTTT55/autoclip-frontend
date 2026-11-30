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

const API_BASE = (process.env.NEXT_PUBLIC_AUTOCLIP_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export default function Home() {
  const [campaignUrl, setCampaignUrl] = useState("");
  const [campaignTitle, setCampaignTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [sourceUrls, setSourceUrls] = useState("");
  const [inspection, setInspection] = useState<CampaignInspection | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [campaignLoading, setCampaignLoading] = useState(false);

  const [videoUrl, setVideoUrl] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [clipStatus, setClipStatus] = useState("");
  const [downloadLink, setDownloadLink] = useState("");
  const [clipLoading, setClipLoading] = useState(false);

  async function inspectCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCampaignError("");
    setInspection(null);
    setCampaignLoading(true);

    const authorized_source_urls = sourceUrls
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const response = await fetch(`${API_BASE}/campaigns/inspect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: campaignUrl,
          title: campaignTitle || null,
          brief: brief || null,
          authorized_source_urls,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const detail = payload?.detail;
        throw new Error(typeof detail === "string" ? detail : "Could not inspect this campaign URL.");
      }
      setInspection(payload as CampaignInspection);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : "Could not reach the AutoClip API.");
    } finally {
      setCampaignLoading(false);
    }
  }

  async function clipVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClipStatus("");
    setDownloadLink("");
    setClipLoading(true);
    try {
      const query = new URLSearchParams({
        source: "youtube",
        url: videoUrl,
        start,
        end,
      });
      const response = await fetch(`${API_BASE}/clip?${query.toString()}`, { method: "POST" });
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
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-xs font-medium text-violet-200">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-300" />
              AI VIDEO WORKSPACE
            </div>
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">AutoClip<span className="text-violet-300">.</span></h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">
              Turn campaign briefs and authorized footage into a focused short-form editing workflow.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-400">
            <div className="text-xs uppercase tracking-wider text-slate-500">Workspace status</div>
            <div className="mt-1 flex items-center gap-2 text-slate-200"><span className="h-2 w-2 rounded-full bg-emerald-400" /> API connection configured by environment</div>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="panel">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">01 / CAMPAIGN INTAKE</p>
                <h2 className="mt-2 text-2xl font-semibold text-white">Start with a campaign</h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">Add a campaign link, its rules, and source material you are authorized to use.</p>
              </div>
              <div className="icon-tile">✳</div>
            </div>

            <form onSubmit={inspectCampaign} className="space-y-4">
              <label className="field-label" htmlFor="campaign-url">Campaign URL <span className="text-violet-300">*</span></label>
              <input id="campaign-url" className="field" type="url" required placeholder="https://whop.com/…" value={campaignUrl} onChange={(event) => setCampaignUrl(event.target.value)} />

              <label className="field-label" htmlFor="campaign-title">Campaign name <span className="font-normal text-slate-500">optional</span></label>
              <input id="campaign-title" className="field" placeholder="e.g. Creator campaign — November" value={campaignTitle} onChange={(event) => setCampaignTitle(event.target.value)} />

              <label className="field-label" htmlFor="campaign-brief">Campaign brief and rules</label>
              <textarea id="campaign-brief" className="field min-h-32 resize-y" placeholder="Paste deliverables, hooks, required mentions, prohibited claims, video length, and other campaign rules…" value={brief} onChange={(event) => setBrief(event.target.value)} />

              <label className="field-label" htmlFor="source-urls">Authorized source video links <span className="font-normal text-slate-500">one URL per line</span></label>
              <textarea id="source-urls" className="field min-h-24 resize-y" placeholder="https://…&#10;https://…" value={sourceUrls} onChange={(event) => setSourceUrls(event.target.value)} />

              <button className="primary-button w-full sm:w-auto" type="submit" disabled={campaignLoading || !campaignUrl.trim()}>
                {campaignLoading ? "Checking campaign…" : "Review campaign details"} <span aria-hidden="true">↗</span>
              </button>
              {campaignError && <p role="alert" className="text-sm text-rose-300">{campaignError}</p>}
            </form>

            {inspection && (
              <div className="mt-7 rounded-2xl border border-violet-300/20 bg-violet-300/[0.06] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="eyebrow">INTAKE RESULT</p>
                    <h3 className="mt-1 text-lg font-semibold text-white">{inspection.title || "Campaign reference"}</h3>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-violet-100">{inspection.provider === "whop" ? "Whop detected" : "Manual campaign"}</span>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-300">{inspection.access_note}</p>
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Next steps</p>
                  <ol className="mt-2 space-y-2">
                    {inspection.next_steps.map((step, index) => <li key={step} className="flex gap-3 text-sm leading-5 text-slate-300"><span className="text-violet-300">0{index + 1}</span><span>{step}</span></li>)}
                  </ol>
                </div>
                <p className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-500">Status: {inspection.inspection_status.replaceAll("_", " ")} · This step validates the reference only; it does not scrape private campaign content or start video processing.</p>
              </div>
            )}
          </div>

          <aside className="space-y-6">
            <div className="panel">
              <p className="eyebrow">WORKFLOW</p>
              <h2 className="mt-2 text-xl font-semibold text-white">From brief to publish-ready</h2>
              <div className="mt-6 space-y-5">
                {[
                  ["01", "Campaign intake", "Capture requirements, source links, and restrictions."],
                  ["02", "Moment selection", "Find strong moments from authorized footage."],
                  ["03", "Clip production", "Reframe, caption, and render vertical edits."],
                  ["04", "Review & publish", "Check compliance and edit your captions before posting."],
                ].map(([number, title, description], index) => (
                  <div className="flex gap-4" key={number}>
                    <div className={`step-number ${index === 0 ? "step-active" : ""}`}>{number}</div>
                    <div><h3 className="text-sm font-medium text-slate-200">{title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p></div>
                  </div>
                ))}
              </div>
              <div className="mt-6 rounded-xl border border-amber-200/15 bg-amber-200/[0.05] p-4 text-xs leading-5 text-amber-100/80">
                Campaign API connections are added only against verified official APIs and the permissions granted to your account.
              </div>
            </div>

            <div className="panel">
              <p className="eyebrow">SUPPORTED TODAY</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="mini-stat"><strong>9:16</strong><span>Vertical format</span></div>
                <div className="mini-stat"><strong>AI</strong><span>Moment selection</span></div>
                <div className="mini-stat"><strong>CAPTIONS</strong><span>Animated subtitles</span></div>
                <div className="mini-stat"><strong>MP4</strong><span>Clip export</span></div>
              </div>
            </div>
          </aside>
        </section>

        <section className="panel mt-6">
          <div className="mb-5">
            <p className="eyebrow">QUICK TOOL</p>
            <h2 className="mt-2 text-xl font-semibold text-white">Manual video clipper</h2>
            <p className="mt-1 text-sm text-slate-400">The existing timestamp-based YouTube clip workflow remains available.</p>
          </div>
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
