"use client";

import { BillingEditor } from "@/components/coach/accounts/BillingEditor";
import { PanelLayout } from "./PanelLayout";

// Ficha del alumno → Pagos y cobro (lo mismo que en Cuentas)
export function BillingPanel({ student, onClose, onChanged }) {
  return (
    <PanelLayout title="Pagos y cobro" subtitle={student.name} onClose={onClose}>
      <BillingEditor student={{ id: student.id, full_name: student.name, access_until: student.accessUntil || null }} onChanged={onChanged} />
    </PanelLayout>
  );
}
