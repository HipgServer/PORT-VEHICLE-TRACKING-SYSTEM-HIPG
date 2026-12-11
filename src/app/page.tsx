import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyToken } from "@/lib/auth/jwt";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("peri_session")?.value;

  if (token) {
    const payload = verifyToken(token);
    if (payload?.role === "driver") {
      redirect("/driver");
    }
  }

  // Directly load the Driver Login page by default
  redirect("/login");
}
