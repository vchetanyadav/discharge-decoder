"use client";

import { useState } from "react";

type ApiError = { error: string };

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = (file !== null || text.trim().length > 0) && !loading;

  async function handleAnalyze() {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (text.trim()) formData.append("text", text);

      const res = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        setError((data as ApiError).error ?? "That did not work. Try again.");
        return;
      }

      setResult(data);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setFile(null);
    setText("");
    setResult(null);
    setError(null);
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-2xl font-medium">Discharge Decoder</h1>
      <p className="mt-2 text-sm text-gray-600">
        Turn hospital discharge papers into a care plan you can actually follow.
      </p>

      <section className="mt-8 space-y-6">
        <div>
          <label htmlFor="file" className="block text-sm font-medium">
            Upload your discharge summary
          </label>
          <p className="mt-1 text-xs text-gray-500">
            A photo or PDF works. Nothing is stored.
          </p>
          <input
            id="file"
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-2 block w-full text-sm"
          />
        </div>

        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-gray-400">
          <span className="h-px flex-1 bg-gray-200" />
          or
          <span className="h-px flex-1 bg-gray-200" />
        </div>

        <div>
          <label htmlFor="text" className="block text-sm font-medium">
            Paste the text instead
          </label>
          <textarea
            id="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder="Paste your discharge instructions here."
            className="mt-2 block w-full rounded border border-gray-300 p-3 text-sm"
          />
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={!canSubmit}
            className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-40"
          >
            {loading ? "Reading your document…" : "Decode my discharge papers"}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded border border-gray-300 px-4 py-2 text-sm"
          >
            Start over
          </button>
        </div>
      </section>

      {error && (
        <p className="mt-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {result != null && (
        <section className="mt-8">
          <h2 className="text-sm font-medium">Raw output</h2>
          <p className="mt-1 text-xs text-gray-500">
            Placeholder view. The care plan interface arrives in Block 2C.
          </p>
          <pre className="mt-2 overflow-x-auto rounded bg-gray-100 p-4 text-xs">
            {JSON.stringify(result, null, 2)}
          </pre>
        </section>
      )}

      <p className="mt-12 border-t border-gray-200 pt-4 text-xs text-gray-500">
        This is not medical advice. Always confirm with your healthcare provider.
      </p>
    </main>
  );
}
