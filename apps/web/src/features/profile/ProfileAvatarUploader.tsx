"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Trash2, Upload } from "lucide-react";

export interface ProfileAvatarUploaderProps {
  readonly initialAvatarUrl: string | null;
  readonly initials: string;
  readonly displayName: string;
}

const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const TARGET_SIZE = 256;

async function resizeImageToSquareDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      el.src = objectUrl;
    });
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));
    const canvas = document.createElement("canvas");
    canvas.width = TARGET_SIZE;
    canvas.height = TARGET_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function AvatarActions(props: {
  readonly avatarUrl: string | null;
  readonly initials: string;
  readonly displayName: string;
  readonly busy: boolean;
  readonly onPick: () => void;
  readonly onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-3.5">
      <button type="button" disabled={props.busy} onClick={props.onPick} title="Upload profile picture" className="relative group w-16 h-16 rounded-xl overflow-hidden bg-header-active text-on-header-active font-mono text-lg font-bold flex items-center justify-center shrink-0 ring-2 ring-on-header/15">
        {props.avatarUrl ? <img src={props.avatarUrl} alt={props.displayName} className="w-full h-full object-cover" /> : <span>{props.initials}</span>}
        <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <Camera className="w-5 h-5 text-white" aria-hidden="true" />
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={props.busy} onClick={props.onPick} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-header-subtle hover:bg-header-active hover:text-on-header-active text-on-header text-xs font-medium transition-colors">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />{props.busy ? "Saving…" : "Upload Photo"}
        </button>
        {props.avatarUrl ? (
          <button type="button" disabled={props.busy} onClick={props.onRemove} title="Remove profile picture" className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-red-500/20 hover:bg-red-500/35 text-red-200 text-xs font-medium transition-colors">
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ProfileAvatarUploader({ initialAvatarUrl, initials, displayName }: ProfileAvatarUploaderProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Please choose a PNG, JPG, or WebP image."); return; }
    if (file.size > MAX_INPUT_BYTES) { setError("Image must be 5 MB or smaller."); return; }
    setBusy(true); setError(null);
    try {
      const dataUrl = await resizeImageToSquareDataUrl(file);
      const res = await fetch("/api/profile/avatar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatarDataUrl: dataUrl }) });
      const body = (await res.json().catch(() => ({}))) as { avatarUrl?: string; message?: string };
      if (!res.ok) setError(body.message ?? "Could not upload picture.");
      else { setAvatarUrl(body.avatarUrl ?? dataUrl); router.refresh(); }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not process image."); }
    finally { setBusy(false); }
  }

  async function handleRemove() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (!res.ok) setError("Could not remove picture.");
      else { setAvatarUrl(null); router.refresh(); }
    } catch { setError("Network error while removing picture."); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-2.5">
      <AvatarActions avatarUrl={avatarUrl} initials={initials} displayName={displayName} busy={busy} onPick={() => inputRef.current?.click()} onRemove={() => { void handleRemove(); }} />
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void handleFileChange(e); }} className="hidden" aria-label="Upload profile picture" />
      {error ? <p className="text-[11px] text-red-300">{error}</p> : null}
    </div>
  );
}
