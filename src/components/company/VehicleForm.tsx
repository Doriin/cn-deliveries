import type { Vehicle } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { saveVehicle } from "@/app/actions/company";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input, Select, Textarea } from "@/components/ui";
import { staffAccounts } from "@/lib/companyData";

export async function VehicleForm({ vehicle }: { vehicle?: Vehicle & { driver: { id: string; name: string } | null } }) {
  const t = await getTranslations("company");
  const tc = await getTranslations("common");
  const drivers: { id: string; name: string }[] = await staffAccounts();
  if (vehicle?.driver && !drivers.some((d) => d.id === vehicle.driverId)) drivers.push(vehicle.driver);
  return (
    <Card>
      <ActionForm action={saveVehicle} className="grid gap-x-4 gap-y-5 md:grid-cols-2">
        {vehicle && <input type="hidden" name="id" value={vehicle.id} />}
        <Field label={t("plate") + " *"}><Input name="plate" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC 123" defaultValue={vehicle?.plate} /></Field>
        <Field label={t("vehicleName") + " *"}><Input name="name" required autoComplete="off" placeholder="Dacia Dokker" defaultValue={vehicle?.name} /></Field>
        <Field label={t("year")}><Input name="year" inputMode="numeric" maxLength={4} autoComplete="off" defaultValue={vehicle?.year ?? ""} /></Field>
        <Field label={t("vin")}><Input name="vin" autoComplete="off" autoCapitalize="characters" spellCheck={false} defaultValue={vehicle?.vin ?? ""} /></Field>
        <Field label={t("driver")} hint={t("driverHint")}>
          <Select name="driverId" defaultValue={vehicle?.driverId ?? ""}>
            <option value="">—</option>
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
        <Field label={tc("notes")} className="md:col-span-2"><Textarea name="notes" rows={2} defaultValue={vehicle?.notes ?? ""} /></Field>
        {vehicle && <label className="flex min-h-10 items-center gap-2.5 text-sm font-medium text-slate-700"><input type="checkbox" name="active" defaultChecked={vehicle.active} /> {t("vehicleActive")}</label>}
        <div className={vehicle ? "flex justify-end" : "flex justify-end md:col-span-2"}><SubmitButton>{tc("save")}</SubmitButton></div>
      </ActionForm>
    </Card>
  );
}
