import { redirect } from "next/navigation";

// The home address (localhost:3000) always opens the login page, even with a saved session,
// so every visit starts from login. After logging in, the login page goes on to /dashboard.
export default function Home() {
  redirect("/login");
}
