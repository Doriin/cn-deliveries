"use client";

import { useState } from "react";
import { Field, Select } from "@/components/ui";

/** Role, and the client the account belongs to, asked only for a client account. */
export function RoleFields({
  roles,
  clients,
  role: initialRole,
  clientId,
  labels,
}: {
  roles: { value: string; label: string }[];
  clients: { id: string; name: string }[];
  role: string;
  clientId: string;
  labels: { role: string; client: string };
}) {
  const [role, setRole] = useState(initialRole);
  return (
    <>
      <Field label={labels.role}>
        <Select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </Select>
      </Field>
      {role === "CLIENT" && (
        <Field label={labels.client + " *"}>
          <Select name="clientId" defaultValue={clientId} required>
            <option value="" disabled>—</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      )}
    </>
  );
}
