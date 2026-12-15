import type { ReactNode } from "react";
import ProtectedPageBoundary from "@/components/ProtectedPageBoundary";

export default function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <ProtectedPageBoundary redirectPath="/workspace">
      {children}
    </ProtectedPageBoundary>
  );
}