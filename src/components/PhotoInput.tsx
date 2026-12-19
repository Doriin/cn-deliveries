"use client";

import { useEffect, useState } from "react";
import { Camera, RotateCcw } from "lucide-react";
import { compressImage } from "@/lib/compressImage";

/** Takes a photo with the phone's camera. `value` is a photo taken before, shown again when the field comes back on screen. */
export function PhotoInput({ value = null, onChange, label, retakeLabel }: { value?: File | null; onChange: (f: File | null) => void; label: string; retakeLabel: string }) {
  const [file, setFile] = useState<File | null>(value);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <label className="cr-photo">
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label={file ? retakeLabel : label}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const small = await compressImage(f);
          setFile(small);
          onChange(small);
        }}
      />
      {preview ? (
        <div className="cr-photo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" />
          <span className="cr-retake" role="img" aria-label={retakeLabel}>
            <RotateCcw aria-hidden />
          </span>
        </div>
      ) : (
        <div className="cr-photo-empty">
          <Camera aria-hidden />
          {label}
        </div>
      )}
    </label>
  );
}
