import { logoutMember } from "@/app/actions/member-portal";

/** Keluar dari portal Member. Melempar error bila server tidak terjangkau. */
export async function signOutMember(beforeLeave?: () => void) {
  await logoutMember();
  beforeLeave?.();
  navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_MEMBER_CACHE" });
  if (typeof caches !== "undefined") {
    const keys = await caches.keys().catch(() => []);
    await Promise.all(keys.map((k) => caches.delete(k))).catch(() => {});
  }
  // Muat ulang penuh supaya data yang diingat useCached ikut hilang
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/member/login");
}
