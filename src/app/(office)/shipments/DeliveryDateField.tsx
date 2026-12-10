"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Field, Input } from "@/components/ui";
import { addDays, todayMD } from "@/lib/dates";

const SHORTCUTS = [["today", 0], ["tomorrow", 1]] as const;

export function DeliveryDateField({ defaultValue = "", min }: { defaultValue?: string; /** Earliest day allowed (YYYY-MM-DD). */ min?: string }) {
  const t = useTranslations("shipments");
  const [value, setValue] = useState(defaultValue);
  const today = todayMD();

  return (
    <div className="min-w-0">
      <Field label={t("desiredDate")}>
        <Input name="desiredDate" type="date" min={min} value={value} onChange={(e) => setValue(e.target.value)} />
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
