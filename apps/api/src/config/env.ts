import { config } from "dotenv";

// .env lives at the repo root; npm runs this app from apps/api.
config({ path: "../../.env" });

export const PORT = Number(process.env.API_PORT ?? 4000);

// Until supplier login exists, every connection is saved for the demo supplier from the seed.
export const DEMO_SUPPLIER_EMAIL = process.env.DEMO_SUPPLIER_EMAIL ?? "demo@supplier.test";
