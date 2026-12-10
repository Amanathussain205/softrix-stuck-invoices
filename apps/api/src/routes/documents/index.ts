import { Router, json } from "express";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, inArray } from "drizzle-orm";
import { DOCUMENT_TYPES, DocumentType } from "@softrix/shared";
import { Db, documents, fixes, invoices, auditLog } from "@softrix/db";
import { getCurrentSupplier } from "../../services/current-supplier";

// New uploads are stored in the database (documents.content), because Vercel's disk is
// wiped after each request. Files uploaded earlier still live on disk, outside git
// (storage/ is in .gitignore); npm runs the API from apps/api, so that is <repo>/storage/documents.
const DOCUMENTS_DIR = path.resolve(process.env.DOCUMENTS_DIR ?? "../../storage/documents");

// 3 MB: sent as base64 (about 4 MB), which stays under Vercel's 4.5 MB request limit.
const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class UploadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

// Check the file really is what its name says (first bytes of the file).
function looksLike(ext: string, bytes: Buffer): boolean {
  if (ext === ".pdf") return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
  if (ext === ".png") return bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return bytes[0] === 0xff && bytes[1] === 0xd8; // JPEG
}

// A W-9 is now on file: fixes that still say "prepare a W-9" can use the one on file instead.
async function useW9OnFile(db: Db, supplierId: string) {
  const open = await db
    .select({ id: fixes.id, payload: fixes.payload })
    .from(fixes)
    .innerJoin(invoices, eq(fixes.invoiceId, invoices.id))
    .where(
      and(
        eq(invoices.supplierId, supplierId),
        eq(fixes.type, "ATTACH_DOCUMENT"),
        inArray(fixes.status, ["PENDING_APPROVAL", "APPROVED"]),
      ),
    );
  for (const f of open) {
    const payload = { ...(f.payload ?? {}) } as Record<string, unknown>;
    const steps = Array.isArray(payload.steps) ? [...(payload.steps as string[])] : [];
    const i = steps.findIndex((s) => /prepare a signed, up-to-date W-9/i.test(s));
    if (i === -1 && !payload.needsFromSupplier) continue;
    if (i !== -1) steps[i] = "Download the W-9 on file (Documents page)";
    payload.steps = steps;
    delete payload.needsFromSupplier;
    await db.update(fixes).set({ payload }).where(eq(fixes.id, f.id));
  }
}

// Files a buyer may ask for: W-9, insurance certificate, ...
export function documentsRouter(db: Db): Router {
  const router = Router();

  router.param("id", (_req, res, next, id: string) => {
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  });

  router.get("/", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const rows = await db
        .select({
          id: documents.id,
          type: documents.type,
          fileName: documents.fileName,
          expiresAt: documents.expiresAt,
          createdAt: documents.createdAt,
        })
        .from(documents)
        .where(eq(documents.supplierId, supplier.id))
        .orderBy(desc(documents.createdAt));
      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  // Upload. Body (JSON): { type: "W9", fileName: "w9.pdf", contentBase64: "...", expiresAt?: "2027-01-31" }
  // The file is sent as base64 text, so this route reads bigger bodies than the rest of the API.
  router.post("/", json({ limit: "8mb" }), async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const body = (req.body ?? {}) as Record<string, unknown>;

      const type = body.type;
      if (typeof type !== "string" || !(DOCUMENT_TYPES as readonly string[]).includes(type)) {
        throw new UploadError("Pick what kind of document this is.");
      }
      const fileName = typeof body.fileName === "string" ? path.basename(body.fileName.trim()).slice(0, 200) : "";
      const ext = path.extname(fileName).toLowerCase();
      if (!fileName || !ALLOWED[ext]) throw new UploadError("Only PDF, PNG or JPG files can be uploaded.");

      const bytes = Buffer.from(typeof body.contentBase64 === "string" ? body.contentBase64 : "", "base64");
      if (bytes.length === 0) throw new UploadError("The file is empty.");
      if (bytes.length > MAX_BYTES) throw new UploadError("The file is bigger than 3 MB.", 413);
      if (!looksLike(ext, bytes)) throw new UploadError(`This file is not a real ${ext.slice(1).toUpperCase()} file.`);

      let expiresAt: Date | null = null;
      if (typeof body.expiresAt === "string" && body.expiresAt) {
        expiresAt = new Date(`${body.expiresAt}T00:00:00Z`);
        if (Number.isNaN(expiresAt.getTime())) throw new UploadError("The expiry date is not valid.");
      }

      const storedName = `${randomUUID()}${ext}`;

      const [row] = await db
        .insert(documents)
        .values({ supplierId: supplier.id, type: type as DocumentType, fileName, storagePath: storedName, content: bytes, expiresAt })
        .returning({
          id: documents.id,
          type: documents.type,
          fileName: documents.fileName,
          expiresAt: documents.expiresAt,
          createdAt: documents.createdAt,
        });
      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "DOCUMENT_UPLOADED",
        details: { documentId: row.id, type, fileName, bytes: bytes.length },
      });
      if (type === "W9") await useW9OnFile(db, supplier.id);

      res.status(201).json(row);
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/file", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [doc] = await db
        .select()
        .from(documents)
        .where(and(eq(documents.id, req.params.id), eq(documents.supplierId, supplier.id)));
      if (!doc) {
        res.status(404).json({ error: "Document not found" });
        return;
      }
      const ext = path.extname(doc.storagePath).toLowerCase();
      res.type(ALLOWED[ext] ?? "application/octet-stream");
      if (doc.content) {
        res.attachment(doc.fileName);
        res.send(doc.content);
        return;
      }
      // Older upload, saved on disk before files moved into the database.
      res.download(path.join(DOCUMENTS_DIR, path.basename(doc.storagePath)), doc.fileName, (err) => {
        if (err && !res.headersSent) res.status(404).json({ error: "The file is missing from storage." });
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/:id", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [doc] = await db
        .delete(documents)
        .where(and(eq(documents.id, req.params.id), eq(documents.supplierId, supplier.id)))
        .returning();
      if (!doc) {
        res.status(404).json({ error: "Document not found" });
        return;
      }
      if (!doc.content) {
        await unlink(path.join(DOCUMENTS_DIR, path.basename(doc.storagePath))).catch(() => undefined);
      }
      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "DOCUMENT_DELETED",
        details: { documentId: doc.id, type: doc.type, fileName: doc.fileName },
      });
      res.json({ id: doc.id, deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
