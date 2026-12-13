import { redirect } from "next/navigation";

export default function MemberDaftarRedirectPage() {
  redirect("/member/login");
}
