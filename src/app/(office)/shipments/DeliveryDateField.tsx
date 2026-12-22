"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Field } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { addDays, todayMD } from "@/lib/dates";

const SHORTCUTS = [["today", 0], ["tomorrow", 1]] as const;

/** From today on; an order whose day has passed can keep it. */
export function DeliveryDateField({ defaultValue = "" }: { defaultValue?: string }) {
  const t = useTranslations("shipments");
  const [value, setValue] = useState(defaultValue);
  const today = todayMD();

  return (
    <div className="min-w-0">
      <Field label={t("desiredDate")}>
        <DateInput name="desiredDate" quick={false} min={defaultValue && defaultValue < today ? defaultValue : today} value={value} onChange={setValue} />
      </Field>
      <div className="mt-2 flex flex-wrap gap-2">
        {SHORTCUTS.map(([label, offset]) => {
          const selected = value === addDays(today, offset);
          return (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={selected ? "primary" : "secondary"}
              aria-pressed={selected}
              onClick={() => setValue(addDays(todayMD(), offset))}
            >
              {t(label)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
