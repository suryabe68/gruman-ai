import type { ReactNode } from "react";
import ProtectedPageBoundary from "@/components/ProtectedPageBoundary";

export default function AssetsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <ProtectedPageBoundary redirectPath="/assets">
      {children}
    </ProtectedPageBoundary>
  );
}