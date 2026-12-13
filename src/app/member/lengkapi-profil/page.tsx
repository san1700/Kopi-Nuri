import { redirect } from "next/navigation";
import Link from "next/link";
import { getMemberAuthSession } from "@/lib/member-auth";

export default async function MemberOnboardingPage() {
  const session = await getMemberAuthSession();
  if (!session) {
    redirect("/member/login");
  }
  if (session.status === "active") {
    redirect("/member/beranda");
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 shadow-sm space-y-4">
        <h1 className="text-xl font-semibold text-[var(--ink)]">
          Lengkapi Profil Member
        </h1>
        <p className="text-sm text-[var(--mut)]">
          Akun Google <span className="font-medium text-[var(--ink)]">{session.email}</span>{" "}
          belum terdaftar sebagai member pada brand ini. Formulir penyelesaian
          profil akan segera tersedia.
        </p>
        <div className="pt-2">
          <Link
            href="/member/login"
            className="inline-flex items-center justify-center rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--in)] transition-colors"
          >
            Kembali ke halaman masuk
          </Link>
        </div>
      </div>
    </main>
  );
}
