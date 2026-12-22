"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { send } from "@/lib/http";
import { prepareLogo } from "@/lib/logo-image";
import { useBusinessStore } from "@/store/business-store";
import { cn } from "@/lib/utils";

/**
 * Upload, replace or delete the business logo. Each takes effect at once: it is
 * saved to the database first, then shown in the sidebar.
 */
export function LogoUploader() {
  const logo = useBusinessStore((s) => s.logo);
  const setBusiness = useBusinessStore((s) => s.set);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<{ error: boolean; text: string } | null>(null);

  async function run(kind: "upload" | "delete", file?: File) {
    setBusy(kind);
    setMsg(null);
    setConfirming(false);
    try {
      const logoUrl = file ? await prepareLogo(file) : null;
      const { business } = await send<{ business: { logoUrl: string | null } }>("PATCH", "/api/business", { logoUrl });
      setBusiness({ logo: business.logoUrl });
      setMsg({ error: false, text: file ? "Logo saved. It's now in the sidebar." : "Logo deleted." });
    } catch (e) {
      setMsg({ error: true, text: e instanceof Error ? e.message : "The logo couldn't be saved." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-2">
        {busy ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="Your logo" className="max-h-full max-w-full object-contain" />
        ) : (
          <ImagePlus className="size-6 text-muted-foreground" aria-label="No logo yet" />
        )}
      </div>
      <div className="min-w-0">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          aria-label="Logo file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be chosen again
            if (file) void run("upload", file);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> {logo ? "Upload new logo" : "Upload logo"}
          </Button>
          {logo &&
            (confirming ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!!busy}
                  onClick={() => void run("delete")}
                  className="bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                >
                  Yes, delete it
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => { setMsg(null); setConfirming(true); }}>
                <Trash2 className="size-4" /> Delete logo
              </Button>
            ))}
        </div>
        <p role="status" className={cn("mt-1.5 text-xs", !msg ? "text-muted-foreground" : msg.error ? "text-destructive" : "text-success")}>
          {msg?.text ?? "PNG, JPG, WebP or SVG, up to 10 MB. Saved as soon as you choose it."}
        </p>
      </div>
    </div>
  );
}
