import { Trash2 } from "lucide-react";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { ActionForm, type FormState } from "@/components/ActionForm";

/** Deletes an employee or a vehicle added by mistake. Shown while nothing is recorded on it. */
export function DeleteRecord({ action, id, label, message }: { action: (s: FormState, f: FormData) => Promise<FormState>; id: string; label: string; message: string }) {
  return (
    <ActionForm action={action} className="mt-4">
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit variant="ghost" size="sm" message={message} className="text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden />{label}</ConfirmSubmit>
    </ActionForm>
  );
}
