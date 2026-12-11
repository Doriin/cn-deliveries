"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw } from "lucide-react";
import { compressImage } from "@/lib/compressImage";

export function PhotoInput({ onChange, label, retakeLabel }: { onChange: (f: File | null) => void; label: string; retakeLabel: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const url = useRef<string | null>(null);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  return (
    <label className="cr-photo cr-tap">
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const small = await compressImage(f);
          if (url.current) URL.revokeObjectURL(url.current);
          url.current = URL.createObjectURL(small);
          setPreview(url.current);
          onChange(small);
        }}
      />
      {preview ? (
        <div className="cr-photo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" />
          <span className="cr-chip">
            <RotateCcw aria-hidden />{retakeLabel}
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
