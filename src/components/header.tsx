"use client";

import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";

export function Header() {
  const { data: session } = useSession();

  const roleBadge =
    session?.user?.role === "GM"
      ? "General Manager"
      : session?.user?.role === "SM"
      ? "Store Manager"
      : "Kasir";

  return (
    <header className="h-14 bg-white dark:bg-kopi-dark-card border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-6 sticky top-0 z-10">
      <div className="text-sm text-gray-500 dark:text-gray-400">
        Sistem Poin Member
      </div>

      <div className="flex items-center gap-4">
        {/* User info */}
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {session?.user?.name}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {roleBadge}
            </p>
          </div>

          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="p-2 rounded-lg text-gray-500 hover:bg-red-50 hover:text-kopi-coral
                       dark:text-gray-400 dark:hover:bg-red-950 dark:hover:text-kopi-coral
                       transition-colors"
            title="Keluar"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

