"use client";

import { useState } from "react";
import {
  Building2,
  Users,
  Landmark,
  Bell,
  Database,
  Check,
  Plus,
  Trash2,
  Upload,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { teamMembers, businessProfileDefaults, products } from "@/lib/mock-data";
import { cn, downloadCSV } from "@/lib/utils";
import type { Role } from "@/types";

type Section = "business" | "team" | "tax" | "notifications" | "data";

const SECTIONS: { value: Section; label: string; icon: typeof Building2 }[] = [
  { value: "business", label: "Business", icon: Building2 },
  { value: "team", label: "Team & roles", icon: Users },
  { value: "tax", label: "Tax & currency", icon: Landmark },
  { value: "notifications", label: "Notifications", icon: Bell },
  { value: "data", label: "Data & backup", icon: Database },
];

const CURRENCIES = ["GHS", "NGN", "USD", "EUR", "GBP", "KES", "ZAR"];

const ROLE_META: Record<Role, { label: string; variant: "default" | "success" | "warning" | "muted" }> = {
  SUPER_ADMIN: { label: "Admin", variant: "default" },
  BUSINESS_OWNER: { label: "Owner", variant: "default" },
  MANAGER: { label: "Manager", variant: "success" },
  ACCOUNTANT: { label: "Accountant", variant: "warning" },
  CASHIER: { label: "Cashier", variant: "muted" },
};

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30";

export default function SettingsPage() {
  const [section, setSection] = useState<Section>("business");
  const [saved, setSaved] = useState(false);

  function markSaved() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your business profile, team, and system preferences.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        {/* Section nav */}
        <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = s.value === section;
            return (
              <button
                key={s.value}
                onClick={() => setSection(s.value)}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:w-full",
                  active
                    ? "bg-brand/10 text-brand"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="size-[18px]" />
                {s.label}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          {section === "business" && <BusinessSection onSave={markSaved} saved={saved} />}
          {section === "team" && <TeamSection />}
          {section === "tax" && <TaxSection onSave={markSaved} saved={saved} />}
          {section === "notifications" && <NotificationsSection onSave={markSaved} saved={saved} />}
          {section === "data" && <DataSection />}
        </div>
      </div>
    </div>
  );
}

function SaveBar({ onSave, saved }: { onSave: () => void; saved: boolean }) {
  return (
    <div className="flex items-center justify-end gap-3 border-t border-border p-4">
      {saved && (
        <span className="flex items-center gap-1.5 text-sm text-success">
          <Check className="size-4" /> All changes saved
        </span>
      )}
      <Button onClick={onSave}>Save changes</Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

// --- Business profile ------------------------------------------------------

function BusinessSection({ onSave, saved }: { onSave: () => void; saved: boolean }) {
  const [form, setForm] = useState(businessProfileDefaults);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const initials = form.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Business profile</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center gap-4">
          <div className="flex size-16 items-center justify-center rounded-xl bg-brand/10 text-xl font-semibold text-brand">
            {initials || "?"}
          </div>
          <div>
            <Button variant="outline" size="sm">
              <Upload className="size-4" /> Upload logo
            </Button>
            <p className="mt-1.5 text-xs text-muted-foreground">PNG or SVG, up to 1MB.</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name">
            <Input value={form.name} onChange={set("name")} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={set("phone")} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={set("email")} />
          </Field>
          <Field label="Tax ID">
            <Input value={form.taxId} onChange={set("taxId")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Address">
              <textarea
                value={form.address}
                onChange={set("address")}
                rows={2}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-ring/30"
              />
            </Field>
          </div>
          <Field label="Currency">
            <select value={form.currency} onChange={set("currency")} className={selectClass}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
      </CardContent>
      <SaveBar onSave={onSave} saved={saved} />
    </Card>
  );
}

// --- Team & roles ----------------------------------------------------------

function TeamSection() {
  const [members, setMembers] = useState(teamMembers);

  function changeRole(id: string, role: string) {
    setMembers((m) => m.map((u) => (u.id === id ? { ...u, role } : u)));
  }
  function remove(id: string) {
    setMembers((m) => m.filter((u) => u.id !== id));
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Team & roles</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {members.length} member(s). Roles control which modules each person can access.
          </p>
        </div>
        <Button size="sm">
          <Plus className="size-4" /> Invite member
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-3 font-medium">Member</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Last active</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {members.map((u) => {
                const meta = ROLE_META[u.role as Role] ?? ROLE_META.CASHIER;
                return (
                  <tr key={u.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                          {u.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium">{u.name}</p>
                          <p className="text-xs text-muted-foreground">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => changeRole(u.id, e.target.value)}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs outline-none focus:border-brand"
                      >
                        {Object.keys(ROLE_META).map((r) => (
                          <option key={r} value={r}>{ROLE_META[r as Role].label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant={u.status === "active" ? "success" : "warning"}>
                        {u.status === "active" ? "Active" : "Invited"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{u.lastActive}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => remove(u.id)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Remove ${u.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="ml-1 inline-flex items-center gap-1.5 px-5 py-3 text-xs text-muted-foreground">
          <ShieldAlert className="size-3.5" />
          Role badge colors mirror the sidebar access rules defined in nav-config.ts.
        </p>
      </CardContent>
    </Card>
  );
}

// --- Tax & currency --------------------------------------------------------

function TaxSection({ onSave, saved }: { onSave: () => void; saved: boolean }) {
  const [currency, setCurrency] = useState("GHS");
  const [taxRate, setTaxRate] = useState("3");
  const [inclusive, setInclusive] = useState(false);
  const [lowStock, setLowStock] = useState("10");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tax & currency</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default currency">
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={selectClass}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Sales tax / VAT rate (%)">
            <Input type="number" min={0} step="0.1" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
          </Field>
          <Field label="Default low-stock threshold">
            <Input type="number" min={0} value={lowStock} onChange={(e) => setLowStock(e.target.value)} />
          </Field>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border p-4">
          <div>
            <p className="text-sm font-medium">Prices include tax</p>
            <p className="text-sm text-muted-foreground">
              When on, the tax portion is calculated out of the listed price rather than added on top.
            </p>
          </div>
          <Switch checked={inclusive} onChange={setInclusive} />
        </div>
      </CardContent>
      <SaveBar onSave={onSave} saved={saved} />
    </Card>
  );
}

// --- Notifications ---------------------------------------------------------

function NotificationsSection({ onSave, saved }: { onSave: () => void; saved: boolean }) {
  const [prefs, setPrefs] = useState({
    lowStock: true,
    dailySummary: true,
    newSale: false,
    syncFailure: true,
    weeklyReport: false,
  });
  const toggle = (k: keyof typeof prefs) => (v: boolean) => setPrefs((p) => ({ ...p, [k]: v }));

  const rows: { key: keyof typeof prefs; title: string; desc: string }[] = [
    { key: "lowStock", title: "Low-stock alerts", desc: "Notify when a product reaches its reorder level." },
    { key: "dailySummary", title: "Daily sales summary", desc: "A morning email with yesterday's totals." },
    { key: "newSale", title: "New sale alerts", desc: "Ping on every completed sale (useful for owners)." },
    { key: "syncFailure", title: "Sync failure alerts", desc: "Warn when offline changes fail to sync." },
    { key: "weeklyReport", title: "Weekly report email", desc: "Send the sales & inventory report every Monday." },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between py-4 first:pt-0 last:pb-0">
            <div className="pr-4">
              <p className="text-sm font-medium">{r.title}</p>
              <p className="text-sm text-muted-foreground">{r.desc}</p>
            </div>
            <Switch checked={prefs[r.key]} onChange={toggle(r.key)} />
          </div>
        ))}
      </CardContent>
      <SaveBar onSave={onSave} saved={saved} />
    </Card>
  );
}

// --- Data & backup ---------------------------------------------------------

function DataSection() {
  const [autoBackup, setAutoBackup] = useState(true);
  const [frequency, setFrequency] = useState("daily");
  const [clearing, setClearing] = useState(false);

  function exportProducts() {
    downloadCSV(
      "products-export",
      ["Name", "SKU", "Category", "Cost", "Price", "Quantity"],
      products.map((p) => [p.name, p.sku, p.category, p.costPrice, p.sellingPrice, p.quantity])
    );
  }

  async function clearCache() {
    if (!confirm("Clear the local offline cache? Unsynced changes will be lost.")) return;
    setClearing(true);
    try {
      const { getDB } = await import("@/lib/offline/db");
      await getDB().delete();
    } catch {
      /* no-op in the starter */
    } finally {
      setClearing(false);
      alert("Offline cache cleared.");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between rounded-lg border border-border p-4">
            <div>
              <p className="text-sm font-medium">Automatic backups</p>
              <p className="text-sm text-muted-foreground">
                Back up your database to cloud storage on a schedule.
              </p>
            </div>
            <Switch checked={autoBackup} onChange={setAutoBackup} />
          </div>

          <Field label="Backup frequency">
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              disabled={!autoBackup}
              className={cn(selectClass, "sm:max-w-xs", !autoBackup && "opacity-50")}
            >
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </Field>

          <div>
            <Button variant="outline" onClick={exportProducts}>
              <Database className="size-4" /> Export products (CSV)
            </Button>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Demo export. Wire this to a full server-side database dump in production.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-destructive">Danger zone</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
            <div>
              <p className="text-sm font-medium">Clear local offline cache</p>
              <p className="text-sm text-muted-foreground">
                Removes the on-device IndexedDB store. Synced data on the server is not affected.
              </p>
            </div>
            <Button variant="destructive" onClick={clearCache} disabled={clearing}>
              <Trash2 className="size-4" /> {clearing ? "Clearing…" : "Clear cache"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
