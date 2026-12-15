import type { ReactNode } from "react";
import ProtectedPageBoundary from "@/components/ProtectedPageBoundary";

export default function StudioLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <ProtectedPageBoundary redirectPath="/studio">
      {children}
    </ProtectedPageBoundary>
  );
}