import { redirect } from "next/navigation";
import { getMemberAuthSession } from "@/lib/member-auth";
import { getOnboardingContext } from "@/app/actions/member-portal";
import { MemberOnboardingForm } from "@/components/member/member-onboarding-form";

export default async function MemberOnboardingPage() {
  const session = await getMemberAuthSession();
  if (!session) {
    redirect("/member/login");
  }
  if (session.status === "active") {
    redirect("/member/beranda");
  }

  const ctx = await getOnboardingContext();
  if (!ctx.success) {
    redirect("/member/login?error=brand_unavailable");
  }

  return (
    <MemberOnboardingForm
      initialEmail={ctx.data.email}
      initialName={ctx.data.name}
      brand={ctx.data.brand}
      signupBonus={ctx.data.signupBonus}
      branches={ctx.data.branches}
    />
  );
}
