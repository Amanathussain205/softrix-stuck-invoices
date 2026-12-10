"use client";

import { useRef, useState } from "react";
import { DOCUMENT_TYPES, type DocumentType } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import { apiFetch, type DocumentRow } from "@/lib/api";
import { formatDate, formatRelative } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorBox, Loading, PageHeader, SectionTitle } from "@/components/ui/States";
import { errorText, useToast } from "@/components/ui/Toast";

const typeLabel: Record<DocumentType, string> = {
  W9: "W-9",
  INSURANCE_CERTIFICATE: "Insurance certificate",
  PURCHASE_ORDER: "Purchase order",
  OTHER: "Other",
};

const MAX_BYTES = 3 * 1024 * 1024; // matches the API (Vercel request size limit)
const ALLOWED = /\.(pdf|png|jpe?g)$/i;

// The file as base64 text (without the "data:...;base64," part).
function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

function sizeText(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function UploadCard({ onUploaded }: { onUploaded: () => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<DocumentType>("W9");
  const [file, setFile] = useState<File | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  function pick(f: File | undefined | null) {
    setError(null);
    if (!f) return;
    if (!ALLOWED.test(f.name)) return setError("Only PDF, PNG or JPG files can be uploaded.");
    if (f.size > MAX_BYTES) return setError("The file is bigger than 3 MB.");
    setFile(f);
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, fileName: file.name, contentBase64: await readAsBase64(file), expiresAt: expiresAt || undefined }),
      });
      toast.success(
        `${typeLabel[type]} uploaded`,
        type === "W9" ? "Fixes that ask for a W-9 now use this one." : file.name,
      );
      setFile(null);
      setExpiresAt("");
      if (fileInput.current) fileInput.current.value = "";
      await onUploaded();
      announceChange();
    } catch (err) {
      setError(errorText(err, "Upload failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section">
      <form onSubmit={upload}>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            dragging ? "border-focus bg-info-bg" : file ? "border-ok bg-ok-bg" : "border-line-strong hover:bg-surface-2"
          }`}
        >
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <span className={`flex h-11 w-11 items-center justify-center rounded-full ${file ? "bg-ok text-white" : "bg-neutral-bg text-ink-2"}`}>
            <Icon name={file ? "check" : "upload"} size={20} />
          </span>
          {file ? (
            <>
              <p className="mt-3 font-medium">{file.name}</p>
              <p className="text-sm text-ink-2">{sizeText(file.size)}. Click to choose a different file.</p>
            </>
          ) : (
            <>
              <p className="mt-3 font-medium">Drop a file here, or click to choose one</p>
              <p className="text-sm text-ink-2">PDF, PNG or JPG, up to 3 MB</p>
            </>
          )}
        </label>

        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="block text-sm">
            <span className="font-medium">What is it?</span>
            <select
              className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-focus focus:outline-none"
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
            <span className="font-medium">Expires on</span> <span className="text-ink-3">(optional)</span>
            <input
              type="date"
              className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-focus focus:outline-none"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </label>
          <Button type="submit" icon="upload" disabled={!file} loading={busy}>
            Upload
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-bad">
            {error}
          </p>
        )}
      </form>
    </Card>
  );
}

function DocumentItem({ doc, onDeleted }: { doc: DocumentRow; onDeleted: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const expiresIn = doc.expiresAt ? (new Date(doc.expiresAt).getTime() - Date.now()) / 86_400_000 : null;

  async function remove() {
    setBusy(true);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: "DELETE" });
      toast.success("Document deleted", doc.fileName);
      setConfirming(false);
      await onDeleted();
      announceChange();
    } catch (err) {
      toast.error("Couldn't delete the document", errorText(err));
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-neutral-bg text-ink-2">
        <Icon name="document" size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium">{doc.fileName}</p>
          <Badge>{typeLabel[doc.type]}</Badge>
          {expiresIn !== null && expiresIn < 0 && <Badge tone="bad">Expired {formatDate(doc.expiresAt)}</Badge>}
          {expiresIn !== null && expiresIn >= 0 && expiresIn < 30 && <Badge tone="warn">Expires {formatDate(doc.expiresAt)}</Badge>}
        </div>
        <p className="mt-0.5 text-sm text-ink-3">
          Uploaded {formatRelative(doc.createdAt)}
          {expiresIn !== null && expiresIn >= 30 && `, valid until ${formatDate(doc.expiresAt)}`}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <a
          href={`/api/documents/${doc.id}/file`}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-ink-2 hover:bg-neutral-bg hover:text-ink"
        >
          <Icon name="download" size={15} />
          Download
        </a>
        <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirming(true)} aria-label={`Delete ${doc.fileName}`}>
          Delete
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`Delete ${doc.fileName}?`}
        confirmLabel="Delete document"
        danger
        busy={busy}
        onConfirm={remove}
        onClose={() => setConfirming(false)}
      >
        The file is removed for good. Fixes that need a {typeLabel[doc.type]} will ask you to upload one again.
      </ConfirmDialog>
    </li>
  );
}

export default function DocumentsPage() {
  const { data, error, loading, reload } = useApi<DocumentRow[]>("/documents");

  return (
    <>
      <PageHeader title="Documents" subtitle="Files buyers ask for before they pay, such as your W-9. Fixes use the ones kept here." />
      <UploadCard onUploaded={reload} />

      <SectionTitle>On file</SectionTitle>
      {loading && !data && <Loading rows={2} />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState icon="document" title="No documents yet">
          Upload your W-9 so fixes that need it can use it straight away.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {data.map((doc) => (
              <DocumentItem key={doc.id} doc={doc} onDeleted={reload} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
