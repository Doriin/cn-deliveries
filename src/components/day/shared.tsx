import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { assignCourierAction, changeStatusAction } from "@/app/actions/shipments";
import type { DayParcel } from "@/lib/day";
import { AssignSelect } from "./AssignSelect";

/** Office actions used on the homepage and the courier day. */

type BtnProps = { variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md" | "lg"; className?: string };

export { ReceiveCash } from "./ReceiveCash";

/** Give a parcel to a courier picked from a menu; choosing applies it. */
export function AssignMenu({ parcel, options, label, className }: { parcel: DayParcel; options: { id: string; name: string }[]; label: string; className?: string }) {
  return (
    <ActionForm action={assignCourierAction} className="contents">
      <input type="hidden" name="id" value={parcel.id} />
      <AssignSelect options={options} label={label} className={className} />
    </ActionForm>
  );
}

/** Send a parcel that is stuck with us back to its sender (→ RETURNING). */
export function ReturnToSender({ parcel, children, ...btn }: { parcel: DayParcel; children: ReactNode } & BtnProps) {
  return (
    <ActionForm action={changeStatusAction} className="contents">
      <input type="hidden" name="id" value={parcel.id} />
      <input type="hidden" name="to" value="RETURNING" />
      <SubmitButton {...btn}>{children}</SubmitButton>
    </ActionForm>
  );
}

/** Confirm a new order (NEW → CONFIRMED). */
export function ConfirmOrder({ parcel, children, ...btn }: { parcel: DayParcel; children: ReactNode } & BtnProps) {
  return (
    <ActionForm action={changeStatusAction} className="contents">
      <input type="hidden" name="id" value={parcel.id} />
      <input type="hidden" name="to" value="CONFIRMED" />
      <SubmitButton {...btn}>{children}</SubmitButton>
    </ActionForm>
  );
}
