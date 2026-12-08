"use client";

import { useRef, useState } from "react";
import { DOCUMENT_TYPES, type DocumentType } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type DocumentRow } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

const typeLabel: Record<DocumentType, string> = {
  W9: "W-9",
  INSURANCE_CERTIFICATE: "Insurance certificate",
  PURCHASE_ORDER: "Purchase order",
  OTHER: "Other",
};

const MAX_BYTES = 5 * 1024 * 1024;

// The file as base64 text (without the "data:...;base64," part).
function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

function UploadCard({ onUploaded }: { onUploaded: () => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<DocumentType>("W9");
  const [file, setFile] = useState<File | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function upload() {
    if (!file) return;
    setError(null);
    setMessage(null);
    if (file.size > MAX_BYTES) {
      setError("The file is bigger than 5 MB.");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          fileName: file.name,
          contentBase64: await readAsBase64(file),
          expiresAt: expiresAt || undefined,
        }),
      });
      setMessage(
        type === "W9"
          ? "W-9 uploaded. Fixes that ask for a W-9 will now use this one."
          : `${typeLabel[type]} uploaded.`,
      );
      setFile(null);
      setExpiresAt("");
      if (fileInput.current) fileInput.current.value = "";
      await onUploaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <p className="font-medium">Upload a document</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="text-xs text-slate-500">What is it?</span>
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value as DocumentType)}
          >
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {typeLabel[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-xs text-slate-500">File (PDF, PNG or JPG, up to 5 MB)</span>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <label className="block text-sm">
          <span className="text-xs text-slate-500">Expires on (optional)</span>
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </label>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button onClick={upload} disabled={!file || busy}>
          {busy ? "Uploading…" : "Upload"}
        </Button>
        {message && <p className="text-sm text-emerald-700">{message}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Card>
  );
}

function DocumentItem({ doc, onDeleted }: { doc: DocumentRow; onDeleted: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expired = doc.expiresAt && new Date(doc.expiresAt).getTime() < Date.now();

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: "DELETE" });
      await onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium">
          <span className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            {typeLabel[doc.type]}
          </span>
          {doc.fileName}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Uploaded {formatDateTime(doc.createdAt)}
          {doc.expiresAt && (
            <span className={expired ? "text-red-600" : ""}>
              {" "}
              · {expired ? "expired" : "expires"} {formatDate(doc.expiresAt)}
            </span>
          )}
        </p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex items-center gap-3 text-sm">
        <a href={`/api/documents/${doc.id}/file`} className="font-medium text-blue-600 hover:underline">
          Download
        </a>
        {confirming ? (
          <>
            <button onClick={remove} disabled={busy} className="font-medium text-red-600 hover:underline">
              {busy ? "Deleting…" : "Yes, delete"}
            </button>
            <button onClick={() => setConfirming(false)} disabled={busy} className="text-slate-500 hover:underline">
              Cancel
            </button>
          </>
        ) : (
          <button onClick={() => setConfirming(true)} className="text-slate-500 hover:text-red-600 hover:underline">
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

export default function DocumentsPage() {
  const { data, error, loading, reload } = useApi<DocumentRow[]>("/documents");

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="Files buyers ask for, such as your W-9. Fixes use the ones on file."
      />
      <UploadCard onUploaded={reload} />

      <h2 className="mt-8 mb-3 text-lg font-semibold">On file</h2>
      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState title="No documents yet">Upload your W-9 so fixes that need it can use it straight away.</EmptyState>
      )}
      {data && data.length > 0 && (
        <Card>
          <ul className="divide-y divide-slate-100">
            {data.map((doc) => (
              <DocumentItem key={doc.id} doc={doc} onDeleted={reload} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
