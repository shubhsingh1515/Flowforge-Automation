"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function PortalIndexPage() {
  const router = useRouter();
  useEffect(() => {
    const hasToken = typeof window !== "undefined" && Boolean(localStorage.getItem("flowforge_portal_token"));
    router.replace(hasToken ? "/portal/dashboard" : "/portal/login");
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F7FB]">
      <div className="h-8 w-8 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
    </div>
  );
}
