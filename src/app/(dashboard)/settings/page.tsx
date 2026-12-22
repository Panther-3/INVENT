"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2, Users, ShieldCheck, Check, Plus, Trash2, Upload, Pencil, Loader2, AlertCircle, Minus,
} from "lucide-react";
import {
  ROLE_PERMISSIONS, ALL_ROLES, ROLE_LABELS as PERM_ROLE_LABELS, PERMISSION_LABELS,
} from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Drawer } from "@/components/ui/drawer";
import { useAuthStore } from "@/store/auth-store";
import { useBusinessStore } from "@/store/business-store";
import { cn } from "@/lib/utils";
import type { Role } from "@/types";

type Section = "business" | "team" | "roles";
const SECTIONS: { value: Section; label: string; icon: typeof Building2 }[] = [
  { value: "business", label: "Business", icon: Building2 },
  { value: "team", label: "Team & users", icon: Users },
  { value: "roles", label: "Roles & permissions", icon: ShieldCheck },
];

const CURRENCIES = ["GHS", "NGN", "USD", "EUR", "GBP", "KES", "ZAR"];
const ROLES: Role[] = ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER", "CASHIER", "ACCOUNTANT"];
const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: "Admin", BUSINESS_OWNER: "Owner", MANAGER: "Manager", CASHIER: "Cashier", ACCOUNTANT: "Accountant",
};
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";
const inputCls = selectClass;

export default function SettingsPage() {
  const [section, setSection] = useState<Section>("business");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Manage your business profile and the people who can sign in.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = s.value === section;
            return (
              <button key={s.value} onClick={() => setSection(s.value)}
                className={cn("flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:w-full",
                  active ? "bg-brand/10 text-brand" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                <Icon className="size-[18px]" /> {s.label}
              </button>
            );
          })}
        </nav>
        <div className="min-w-0">
          {section === "business" && <BusinessSection />}
          {section === "team" && <TeamSection />}
          {section === "roles" && <RolesSection />}
        </div>
      </div>
    </div>
  );
}

function Banner({ tone, children }: { tone: "success" | "error"; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-center gap-2 rounded-md px-3 py-2 text-sm",
      tone === "success" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
      {tone === "success" ? <Check className="size-4" /> : <AlertCircle className="size-4" />}
      {children}
    </div>
  );
}

// --- Business profile ------------------------------------------------------

type BusinessForm = { name: string; currency: string; phone: string; email: string; address: string; taxId: string; logoUrl: string | null };
const EMPTY_BUSINESS: BusinessForm = { name: "", currency: "GHS", phone: "", email: "", address: "", taxId: "", logoUrl: null };

function BusinessSection() {
  const setBusiness = useBusinessStore((s) => s.set);
  const [form, setForm] = useState<BusinessForm>(EMPTY_BUSINESS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/business");
        if (res.ok) {
          const { business } = await res.json();
          setForm({
            name: business.name ?? "", currency: business.currency ?? "GHS",
            phone: business.phone ?? "", email: business.email ?? "",
            address: business.address ?? "", taxId: business.taxId ?? "", logoUrl: business.logoUrl ?? null,
          });
        } else {
          setMsg({ tone: "error", text: "Couldn't load the business profile." });
        }
      } catch {
        setMsg({ tone: "error", text: "Couldn't reach the server." });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const set = (k: keyof BusinessForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_048_576) { setMsg({ tone: "error", text: "Please choose an image under 1 MB." }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      // The logo shows on every page (sidebar), so keep it small: photos are
      // scaled down to 256px. SVGs are already small and stay sharp as they are.
      if (file.type === "image/svg+xml") return setForm((f) => ({ ...f, logoUrl: dataUrl }));
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 256 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const small = canvas.toDataURL("image/png");
        setForm((f) => ({ ...f, logoUrl: small.length < dataUrl.length ? small : dataUrl }));
      };
      img.onerror = () => setMsg({ tone: "error", text: "That image couldn't be read. Try a PNG or JPG." });
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function save() {
    setSaving(true); setMsg(null);
    try {
      const res = await fetch("/api/business", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setMsg({ tone: "error", text: data?.error ?? "Could not save." }); return; }
      const b = data.business;
      setBusiness({ name: b.name, currency: b.currency, logo: b.logoUrl ?? null });
      const auth = useAuthStore.getState();
      if (auth.user) auth.setSession({ ...auth.user, businessName: b.name }, auth.token ?? "");
      setMsg({ tone: "success", text: "Saved. Changes apply across the app." });
    } catch {
      setMsg({ tone: "error", text: "Couldn't reach the server." });
    } finally {
      setSaving(false);
    }
  }

  const initials = form.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  if (loading) return <Card className="flex items-center justify-center p-12"><Loader2 className="size-5 animate-spin text-muted-foreground" /></Card>;

  return (
    <Card>
      <CardHeader><CardTitle>Business profile</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center gap-4">
          <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl bg-brand/10 text-xl font-semibold text-brand">
            {form.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.logoUrl} alt="Logo" className="size-full object-contain" />
            ) : (initials || "?")}
          </div>
          <div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={onLogo} className="hidden" />
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="size-4" /> Upload logo</Button>
              {form.logoUrl && <Button variant="ghost" size="sm" onClick={() => setForm((f) => ({ ...f, logoUrl: null }))}>Remove</Button>}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">PNG, SVG, JPG or WebP, up to 1MB.</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Business name</Label><Input value={form.name} onChange={set("name")} /></div>
          <div className="space-y-1.5"><Label>Phone</Label><Input value={form.phone} onChange={set("phone")} /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={form.email} onChange={set("email")} /></div>
          <div className="space-y-1.5"><Label>Tax ID</Label><Input value={form.taxId} onChange={set("taxId")} /></div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Address</Label>
            <textarea value={form.address} onChange={set("address")} rows={2}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30" />
          </div>
          <div className="space-y-1.5">
            <Label>Currency</Label>
            <select value={form.currency} onChange={set("currency")} className={selectClass}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
      </CardContent>
      <div className="flex items-center justify-end gap-3 border-t border-border p-4">
        {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
        <Button onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Save changes</Button>
      </div>
    </Card>
  );
}

// --- Team & users ----------------------------------------------------------

interface TeamUser {
  id: string; name: string; email: string; role: Role;
  isActive: boolean; lastLoginAt: string | null; createdAt: string;
}

function TeamSection() {
  const meId = useAuthStore((s) => s.user?.id);
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [editing, setEditing] = useState<TeamUser | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/users");
      if (res.ok) { const { users } = await res.json(); setUsers(users); }
      else setMsg({ tone: "error", text: "Couldn't load users." });
    } catch { setMsg({ tone: "error", text: "Couldn't reach the server." }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function remove(id: string) {
    setMsg(null);
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => null);
    if (!res.ok) { setMsg({ tone: "error", text: data?.error ?? "Could not delete." }); return; }
    setConfirmId(null);
    setMsg({ tone: "success", text: "User removed." });
    load();
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Team & users</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{users.length} member(s). Create a login and share the email + password with each person.</p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" /> Add user</Button>
      </CardHeader>
      <CardContent className="p-0">
        {msg && <div className="px-5 pt-4"><Banner tone={msg.tone}>{msg.text}</Banner></div>}
        {loading ? (
          <div className="flex justify-center p-12"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Member</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last login</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                          {u.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium">{u.name}{u.id === meId && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
                          <p className="text-xs text-muted-foreground">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3"><Badge variant="muted">{ROLE_LABEL[u.role]}</Badge></td>
                    <td className="px-5 py-3"><Badge variant={u.isActive ? "success" : "warning"}>{u.isActive ? "Active" : "Disabled"}</Badge></td>
                    <td className="px-5 py-3 text-muted-foreground">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "—"}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setEditing(u)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${u.name}`}><Pencil className="size-4" /></button>
                        {u.id !== meId && (
                          confirmId === u.id ? (
                            <span className="flex items-center gap-1">
                              <button onClick={() => remove(u.id)} className="rounded-md bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">Confirm</button>
                              <button onClick={() => setConfirmId(null)} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted">Cancel</button>
                            </span>
                          ) : (
                            <button onClick={() => setConfirmId(u.id)} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${u.name}`}><Trash2 className="size-4" /></button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <UserDrawer
        open={adding} mode="add" onClose={() => setAdding(false)}
        onDone={(text) => { setAdding(false); setMsg({ tone: "success", text }); load(); }}
      />
      <UserDrawer
        open={!!editing} mode="edit" user={editing} onClose={() => setEditing(null)}
        onDone={(text) => { setEditing(null); setMsg({ tone: "success", text }); load(); }}
      />
    </Card>
  );
}

function UserDrawer({
  open, mode, user, onClose, onDone,
}: {
  open: boolean; mode: "add" | "edit"; user?: TeamUser | null; onClose: () => void; onDone: (msg: string) => void;
}) {
  const blank = { name: "", email: "", password: "", role: "CASHIER" as Role };
  const [form, setForm] = useState(blank);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (mode === "edit" && user) {
      setForm({ name: user.name, email: user.email, password: "", role: user.role });
      setActive(user.isActive);
    } else {
      setForm(blank); setActive(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user, mode]);

  async function submit() {
    setErr("");
    if (!form.name.trim()) return setErr("Name is required.");
    if (!form.email.trim()) return setErr("Email is required.");
    if (mode === "add" && form.password.length < 6) return setErr("Password must be at least 6 characters.");
    if (mode === "edit" && form.password && form.password.length < 6) return setErr("New password must be at least 6 characters.");

    setSaving(true);
    try {
      let res: Response;
      if (mode === "add") {
        res = await fetch("/api/users", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: form.name.trim(), email: form.email.trim(), password: form.password, role: form.role }),
        });
      } else {
        const body: Record<string, unknown> = { name: form.name.trim(), email: form.email.trim(), role: form.role, isActive: active };
        if (form.password) body.password = form.password;
        res = await fetch(`/api/users/${user!.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) { setErr(data?.error ?? "Could not save."); return; }
      onDone(mode === "add" ? "User created. Share the email and password with them." : "User updated.");
    } catch {
      setErr("Couldn't reach the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer open={open} onClose={onClose}
      title={mode === "add" ? "Add user" : "Edit user"}
      subtitle={mode === "add" ? "Create a login for a teammate" : user?.email}
      footer={
        <div className="space-y-2">
          {err && <p className="text-xs text-destructive">{err}</p>}
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button className="flex-1" onClick={submit} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}{mode === "add" ? "Create user" : "Save changes"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5"><Label>Full name</Label><Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></div>
        <div className="space-y-1.5">
          <Label>Role</Label>
          <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as Role }))} className={inputCls}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>{mode === "add" ? "Temporary password" : "Reset password (optional)"}</Label>
          <Input type="text" value={form.password} placeholder={mode === "add" ? "At least 6 characters" : "Leave blank to keep current"}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
          <p className="text-xs text-muted-foreground">The user signs in with their email and this password, and can be given a new one here anytime.</p>
        </div>
        {mode === "edit" && (
          <div className="flex items-center justify-between rounded-lg border border-border p-3">
            <div><p className="text-sm font-medium">Active</p><p className="text-xs text-muted-foreground">Turn off to block sign-in without deleting.</p></div>
            <Switch checked={active} onChange={setActive} />
          </div>
        )}
      </div>
    </Drawer>
  );
}

// --- Roles & permissions (read-only matrix) --------------------------------

function RolesSection() {
  let lastGroup = "";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles &amp; permissions</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          What each role can see and do. Assign a role to each user in <span className="font-medium">Team &amp; users</span>.
        </p>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 text-left font-medium">Permission</th>
                {ALL_ROLES.map((r) => (
                  <th key={r} className="px-3 py-3 text-center font-medium">{PERM_ROLE_LABELS[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_LABELS.map((row) => {
                const showGroup = row.group !== lastGroup;
                lastGroup = row.group;
                return (
                  <tr key={row.permission} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-2.5">
                      {showGroup && <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{row.group}</div>}
                      <div>{row.label}</div>
                    </td>
                    {ALL_ROLES.map((r) => {
                      const has = ROLE_PERMISSIONS[r].includes(row.permission);
                      return (
                        <td key={r} className="px-3 py-2.5 text-center">
                          {has
                            ? <Check className="mx-auto size-4 text-success" />
                            : <Minus className="mx-auto size-4 text-muted-foreground/40" />}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          These are enforced in three places: the sidebar hides pages a role can&apos;t open, the app blocks direct
          navigation to them, and the server rejects unauthorized actions.
        </p>
      </CardContent>
    </Card>
  );
}