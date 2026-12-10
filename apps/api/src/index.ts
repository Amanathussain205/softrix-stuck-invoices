import { PORT, WEB_URL } from "./config/env";
import app from "./app";

// Local server: npm run dev:api. On Vercel, api/index.ts uses the same app instead.
app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  console.log(`Dashboard expected at ${WEB_URL}`);
});
