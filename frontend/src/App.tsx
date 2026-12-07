import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createGeneration,
  getModel,
  listGenerations,
  listModels,
  type AvailableModel,
  type GenerationHistoryItem,
  type GenerationResponse,
  type ModelParameter,
} from "./api";

function valueForField(parameter: ModelParameter): string {
  if (parameter.default === undefined) return "";
  if (parameter.enum?.length) return JSON.stringify(parameter.default);
  return typeof parameter.default === "string"
    ? parameter.default
    : JSON.stringify(parameter.default);
}

function parseParameterValue(parameter: ModelParameter, raw: string): unknown {
  if (parameter.enum?.length) return JSON.parse(raw) as unknown;
  if (parameter.type === "string") return raw;
  if (parameter.type === "boolean") return raw === "true";
  if (parameter.type === "number" || parameter.type === "integer") {
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`${parameter.name} must be a number.`);
    return value;
  }
  return JSON.parse(raw) as unknown;
}

function imageSource(image: string): string {
  if (/^(https?:|data:|blob:)/i.test(image)) return image;
  const mime = image.startsWith("/9j/")
    ? "image/jpeg"
    : image.startsWith("iVBORw0KGgo")
      ? "image/png"
      : image.startsWith("UklGR")
        ? "image/webp"
        : "image/jpeg";
  return `data:${mime};base64,${image}`;
}

function Icon({ name }: { name: "spark" | "arrow" | "external" | "image" }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (name === "spark") return <svg {...common}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></svg>;
  if (name === "arrow") return <svg {...common}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
  if (name === "external") return <svg {...common}><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" /></svg>;
  return <svg {...common}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>;
}

function ParameterControl({
  parameter,
  value,
  onChange,
}: {
  parameter: ModelParameter;
  value: string;
  onChange: (value: string) => void;
}) {
  const controlClass = "field-control";
  const hasEnum = Boolean(parameter.enum?.length);
  let control;

  if (hasEnum) {
    control = (
      <select className={controlClass} value={value} required={parameter.required} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose an option</option>
        {parameter.enum?.map((option, index) => (
          <option key={`${parameter.name}-${index}`} value={JSON.stringify(option)}>{String(option)}</option>
        ))}
      </select>
    );
  } else if (parameter.type === "boolean") {
    control = (
      <select className={controlClass} value={value} required={parameter.required} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose true or false</option>
        <option value="true">True</option>
        <option value="false">False</option>
      </select>
    );
  } else if (parameter.type === "array") {
    control = (
      <textarea
        className={`${controlClass} min-h-24 font-mono text-xs`}
        value={value}
        required={parameter.required}
        placeholder='["item one", "item two"]'
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else {
    control = (
      <input
        className={controlClass}
        type={parameter.type === "number" || parameter.type === "integer" ? "number" : "text"}
        step={parameter.type === "integer" ? 1 : parameter.type === "number" ? "any" : undefined}
        min={parameter.constraints?.min}
        max={parameter.constraints?.max}
        minLength={parameter.constraints?.minLength}
        maxLength={parameter.constraints?.maxLength}
        pattern={parameter.constraints?.pattern}
        value={value}
        required={parameter.required}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  return (
    <label className="block space-y-2">
      <span className="flex items-center justify-between gap-3 text-sm font-medium text-stone-800">
        <span>{parameter.name}<span className="ml-1 text-stone-400">{parameter.required ? "*" : ""}</span></span>
        {parameter.default !== undefined && <span className="text-xs font-normal text-stone-400">Default: {String(parameter.default)}</span>}
      </span>
      {control}
      {parameter.description && <span className="block text-xs leading-5 text-stone-500">{parameter.description}</span>}
      {(parameter.constraints?.min !== undefined || parameter.constraints?.max !== undefined) && (
        <span className="block text-[11px] text-stone-400">
          {parameter.constraints.min !== undefined ? `Min ${parameter.constraints.min}` : ""}
          {parameter.constraints.min !== undefined && parameter.constraints.max !== undefined ? " · " : ""}
          {parameter.constraints.max !== undefined ? `Max ${parameter.constraints.max}` : ""}
        </span>
      )}
    </label>
  );
}

export default function App() {
  const [models, setModels] = useState<AvailableModel[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [model, setModel] = useState<AvailableModel | null>(null);
  const [provider, setProvider] = useState("");
  const [prompt, setPrompt] = useState("");
  const [parameterValues, setParameterValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<GenerationResponse | null>(null);
  const [history, setHistory] = useState<GenerationHistoryItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    listModels()
      .then((available) => {
        if (!active) return;
        setModels(available);
        if (available[0]) setSelectedSlug(available[0].slug);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load models.");
      })
      .finally(() => { if (active) setListLoading(false); });
    return () => { active = false; };
  }, []);

  async function refreshHistory() {
    try {
      setHistoryError("");
      setHistory(await listGenerations());
    } catch (reason) {
      setHistoryError(reason instanceof Error ? reason.message : "Could not load your creations.");
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => { void refreshHistory(); }, []);

  useEffect(() => {
    if (!selectedSlug) {
      setModel(null);
      setProvider("");
      setParameterValues({});
      return;
    }
    let active = true;
    setDetailLoading(true);
    setError("");
    setModel(null);
    getModel(selectedSlug)
      .then((detail) => {
        if (!active) return;
        setModel(detail);
        setProvider(detail.providers.length === 1 ? detail.providers[0] ?? "" : "");
        setParameterValues(Object.fromEntries(detail.parameters.map((parameter) => [parameter.name, valueForField(parameter)])));
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load model details.");
      })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedSlug]);

  const canGenerate = useMemo(
    () => Boolean(model && provider && prompt.trim() && !detailLoading && !generating),
    [detailLoading, generating, model, prompt, provider],
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!model || !provider || !prompt.trim()) return;
    setError("");
    setNotice("");
    setResult(null);

    let parameters: Record<string, unknown>;
    try {
      parameters = {};
      for (const definition of model.parameters) {
        const raw = parameterValues[definition.name] ?? "";
        if (!raw && !definition.required) continue;
        if (!raw && definition.type === "array") continue;
        parameters[definition.name] = parseParameterValue(definition, raw);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check the parameter values.");
      return;
    }

    setGenerating(true);
    try {
      const generated = await createGeneration({
        prompt: prompt.trim(),
        model: model.slug,
        provider,
        parameters,
      });
      setResult(generated);
      if (generated.status === "succeeded") void refreshHistory();
      if (generated.status !== "succeeded" || !generated.image) {
        setError("The API returned without a completed image.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Image generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  const image = result?.status === "succeeded" && result.image ? imageSource(result.image) : "";

  return (
    <div className="min-h-screen bg-[#f5f5f2] text-stone-900">
      <header className="border-b border-stone-200/80 bg-[#f9f9f6]">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <a className="flex items-center gap-3" href="/" aria-label="AI Media Platform home">
            <span className="grid size-9 place-items-center rounded-xl bg-stone-900 text-white"><Icon name="spark" /></span>
            <span className="text-sm font-semibold tracking-tight">AI Media Platform</span>
            <span className="hidden rounded-full border border-stone-200 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500 sm:inline-flex">Playground</span>
          </a>
          <nav className="flex items-center gap-5 text-sm text-stone-500">
            <a className="transition hover:text-stone-900" href="https://github.com/QamerZaman123/Ai-Media-Platform" target="_blank" rel="noreferrer">GitHub <span className="ml-1 inline-block align-middle"><Icon name="external" /></span></a>
            <a className="hidden transition hover:text-stone-900 sm:block" href="#" onClick={(event) => { event.preventDefault(); setNotice("Documentation is coming soon."); }}>Docs</a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <div className="mb-9 max-w-2xl">
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
            <span className="size-1.5 rounded-full bg-emerald-500" /> Image generation
          </div>
          <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Turn a prompt into an image.</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-stone-500 sm:text-base">Choose a model, tune its available parameters, and send a request through your configured provider.</p>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(360px,0.9fr)_minmax(0,1.1fr)]">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_2px_10px_rgba(28,25,23,0.025)] sm:p-7">
            <div className="mb-6 flex items-center justify-between border-b border-stone-100 pb-5">
              <div>
                <h2 className="text-base font-semibold tracking-tight">Generation setup</h2>
                <p className="mt-1 text-xs text-stone-500">Configure your request</p>
              </div>
              <span className="rounded-md bg-stone-100 px-2 py-1 font-mono text-[10px] text-stone-500">POST /generations</span>
            </div>

            {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800">{error}</div>}
            {notice && <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{notice}</div>}

            <form className="space-y-5" onSubmit={handleSubmit}>
              <label className="block space-y-2">
                <span className="text-sm font-medium text-stone-800">Model</span>
                <select className="field-control" value={selectedSlug} disabled={listLoading || models.length === 0} onChange={(event) => { setSelectedSlug(event.target.value); setResult(null); }}>
                  {listLoading && <option value="">Loading models…</option>}
                  {!listLoading && models.length === 0 && <option value="">No models available</option>}
                  {models.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                </select>
                {model?.description && <span className="block text-xs leading-5 text-stone-500">{model.description}</span>}
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium text-stone-800">Provider</span>
                <select className="field-control" value={provider} disabled={detailLoading || !model} required onChange={(event) => setProvider(event.target.value)}>
                  <option value="">Select a provider</option>
                  {model?.providers.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
                {model?.providers.length === 1 && <span className="block text-xs text-stone-400">Only configured provider for this model.</span>}
                {model && model.providers.length > 1 && <span className="block text-xs text-stone-400">Choose which configured provider to use.</span>}
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium text-stone-800">Prompt <span className="text-red-500">*</span></span>
                <textarea className="field-control min-h-32 resize-y leading-6" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe the image you want to create…" required maxLength={4000} />
                <span className="block text-right text-[11px] text-stone-400">{prompt.length} characters</span>
              </label>

              {model && model.parameters.length > 0 && (
                <div className="space-y-4 border-t border-stone-100 pt-5">
                  <div><h3 className="text-sm font-semibold text-stone-800">Parameters</h3><p className="mt-1 text-xs text-stone-500">Options supported by this model</p></div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {model.parameters.map((parameter) => (
                      <ParameterControl key={parameter.name} parameter={parameter} value={parameterValues[parameter.name] ?? ""} onChange={(value) => setParameterValues((current) => ({ ...current, [parameter.name]: value }))} />
                    ))}
                  </div>
                </div>
              )}

              <button className="group flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300" type="submit" disabled={!canGenerate}>
                {generating ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Generating image…</> : <>Generate image <span className="transition-transform group-hover:translate-x-0.5"><Icon name="arrow" /></span></>}
              </button>
              <p className="text-center text-[11px] leading-5 text-stone-400">Provider credentials are configured on the backend and are never sent to this page.</p>
            </form>
          </section>

          <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-[0_2px_10px_rgba(28,25,23,0.025)]">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-5 sm:px-7">
              <div><h2 className="text-base font-semibold tracking-tight">Output</h2><p className="mt-1 text-xs text-stone-500">Your generated image appears here</p></div>
              {result?.status && <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${result.status === "succeeded" ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-600"}`}>{result.status}</span>}
            </div>
            <div className="grid min-h-[400px] place-items-center bg-[#fafaf8] p-5 sm:min-h-[540px] sm:p-8">
              {generating ? (
                <div className="text-center"><span className="mx-auto mb-4 block size-9 animate-spin rounded-full border-[3px] border-stone-200 border-t-stone-700" /><p className="text-sm font-medium text-stone-700">Creating your image</p><p className="mt-1 text-xs text-stone-400">The provider is processing your prompt.</p></div>
              ) : image ? (
                <div className="w-full"><img className="mx-auto max-h-[680px] w-full rounded-lg object-contain" src={image} alt={result?.prompt || "Generated result"} /><div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500"><div><span>Model: {result?.model || model?.name || "—"}</span><span className="ml-3 font-mono">ID: {result?.id}</span></div><a className="rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-stone-700" href={result?.downloadUrl || image} download>Download image</a></div></div>
              ) : (
                <div className="max-w-xs text-center"><div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl border border-stone-200 bg-white text-stone-400"><Icon name="image" /></div><p className="text-sm font-medium text-stone-700">Nothing generated yet</p><p className="mt-1.5 text-xs leading-5 text-stone-400">Your image preview and request details will show up here after generation.</p></div>
              )}
            </div>
          </section>
        </div>

        <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-[0_2px_10px_rgba(28,25,23,0.025)] sm:p-7">
          <div className="mb-5 flex items-end justify-between gap-4 border-b border-stone-100 pb-5">
            <div><h2 className="text-base font-semibold tracking-tight">Your creations</h2><p className="mt-1 text-xs text-stone-500">Recent successful generations saved to your backend and Cloudinary.</p></div>
            <button className="text-xs font-medium text-stone-600 underline decoration-stone-300 underline-offset-4 hover:text-stone-900" type="button" onClick={() => { setHistoryLoading(true); void refreshHistory(); }}>Refresh</button>
          </div>
          {historyError && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{historyError}</p>}
          {historyLoading ? <p className="py-8 text-center text-sm text-stone-400">Loading creations…</p> : history.length === 0 ? <p className="py-8 text-center text-sm text-stone-400">No saved creations yet. Generate an image to start your collection.</p> : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {history.map((item) => (
                <article key={item.id} className="overflow-hidden rounded-xl border border-stone-200 bg-[#fafaf8]">
                  {item.image && <img className="aspect-square w-full object-cover" src={imageSource(item.image)} alt={item.prompt} loading="lazy" />}
                  <div className="space-y-3 p-3.5">
                    <p className="line-clamp-2 min-h-10 text-xs leading-5 text-stone-700">{item.prompt}</p>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-stone-400"><span>{item.model || "Image model"} · {item.provider}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString()}</time></div>
                    {item.image && <a className="block rounded-lg border border-stone-200 bg-white px-3 py-2 text-center text-xs font-semibold text-stone-700 transition hover:border-stone-400 hover:text-stone-900" href={item.downloadUrl || imageSource(item.image)} download>Download</a>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-8 flex flex-col justify-between gap-2 text-[11px] text-stone-400 sm:flex-row"><span>Self-hosted playground · Bring your own provider configuration</span><span>AI Media Platform</span></footer>
      </main>
    </div>
  );
}
