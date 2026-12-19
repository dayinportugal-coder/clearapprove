import { Lozenge } from "@forge/react";
import type { ApprovalState } from "../core/types";

export function StateLozenge({ state }: { state: ApprovalState }) {
  switch (state) {
    case "APPROVED":
      return <Lozenge appearance="success">Approved</Lozenge>;
    case "IN_REVIEW":
      return <Lozenge appearance="inprogress">In Review</Lozenge>;
    case "REJECTED":
      return <Lozenge appearance="removed">Rejected</Lozenge>;
    case "OUTDATED":
      return <Lozenge appearance="moved">Outdated</Lozenge>;
    default:
      return <Lozenge appearance="default">Draft</Lozenge>;
  }
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}
