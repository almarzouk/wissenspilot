"use client";

import { ArchiveDesk } from "@/components/dashboard/archive-desk";
import { StaffDesk } from "@/components/dashboard/staff-desk";
import { SupportDesk } from "@/components/dashboard/support-desk";
import { useSession } from "@/lib/session";

export default function Overview() {
  const { role } = useSession().user;
  if (role === "admin" || role === "redakteur") return <ArchiveDesk />;
  if (role === "support") return <SupportDesk />;
  return <StaffDesk />;
}
