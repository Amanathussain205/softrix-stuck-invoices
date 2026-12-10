// Vercel entry: every request to the API project is sent here (see vercel.json).
// Same Express app as `npm run dev:api`, just without app.listen.
import app from "../src/app";

export default app;
