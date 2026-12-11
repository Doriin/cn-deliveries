"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Paperclip } from "lucide-react";
import { MAX_DOCUMENT_BYTES, MAX_DOCUMENT_FILES } from "@/lib/company";
import { compressImage } from "@/lib/compressImage";

const LARGE = 1.5 * 1024 * 1024;

/**
 * Picks the pages of a document. Large photos are made smaller before they are sent, still sharp enough to read and print.
 * What is still too large is refused here: the server would cut the upload short.
 */
export function FileInput({ name, accept, multiple, label, chosen }: { name: string; accept: string; multiple?: boolean; label: string; chosen: (count: number) => string }) {
  const t = useTranslations("company");
  const te = useTranslations("errors");
  const [names, setNames] = useState<string[]>([]);
  const [refused, setRefused] = useState(false);

  async function pick(el: HTMLInputElement) {
    const files = [...(el.files ?? [])];
    setNames(files.map((f) => f.name));
    setRefused(false);
    // The form cannot be sent until the photos are ready.
    el.setCustomValidity(t("filesPreparing"));
    const ready = new DataTransfer();
    for (const f of files) ready.items.add(f.type.startsWith("image/") && f.size > LARGE ? await compressImage(f, 2400, 0.82) : f);
    el.setCustomValidity("");
    const fits = files.length <= MAX_DOCUMENT_FILES && [...ready.files].reduce((sum, f) => sum + f.size, 0) <= MAX_DOCUMENT_BYTES;
    // Replacing the list does not fire another change event.
    el.files = fits ? ready.files : new DataTransfer().files;
    if (!fits) setNames([]);
    setRefused(!fits);
  }

  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-600 transition-colors duration-150 hover:border-slate-400 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-600">
        <Paperclip className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <input type="file" name={name} accept={accept} multiple={multiple} className="sr-only" onChange={(e) => pick(e.currentTarget)} />
        <span className="min-w-0 truncate" aria-live="polite">{names.length === 0 ? label : names.length === 1 ? names[0] : chosen(names.length)}</span>
      </label>
      {refused && <p role="alert" className="mt-1.5 text-[13px] text-red-700">{te("invalidDocument")}</p>}
    </>
  );
}
