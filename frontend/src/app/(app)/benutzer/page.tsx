"use client";

import { useQuery } from "@tanstack/react-query";
import { Copy, KeyRound, Pencil, UserPlus } from "lucide-react";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams, type Column } from "@/components/app/data-table";
import { Field, FormDialog, selectClass, useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { QueryView } from "@/components/app/states";
import { GroupPicker, useGroups } from "@/components/content/group-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, totalPages, type S } from "@/lib/api";
import { relative } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { useList } from "@/lib/queries";

type User = S<"UserOut">;

function InitialPassword({ pw, onClose }: { pw: string | null; onClose: () => void }) {
  return (
    <Dialog open={!!pw} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Startpasswort</DialogTitle>
          <DialogDescription>Wird nur einmal angezeigt. Bitte sicher übermitteln; die Person ändert es nach der Anmeldung.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-xl bg-secondary px-3 py-2 font-mono text-sm">{pw}</code>
          <Button
            variant="outline"
            size="icon"
            aria-label="Kopieren"
            onClick={() => {
              void navigator.clipboard.writeText(pw ?? "");
              toast.success("Kopiert.");
            }}
          >
            <Copy />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UserForm({ u, onPassword }: { u?: User; onPassword: (pw: string) => void }) {
  const detail = useQuery({ queryKey: ["user", u?.id], queryFn: () => api<S<"UserDetail">>(`/users/${u!.id}`), enabled: !!u });
  const [f, setF] = useState({
    email: u?.email ?? "",
    first_name: u?.first_name ?? "",
    last_name: u?.last_name ?? "",
    department: u?.department ?? "",
    job_title: u?.job_title ?? "",
    role: u?.role ?? "mitarbeiter",
    is_active: u?.is_active ?? true,
  });
  const [groups, setGroups] = useState<string[] | null>(null);
  const gids = groups ?? detail.data?.groups.map((g) => g.id) ?? [];
  const save = useAction(
    async () => {
      if (u) return api(`/users/${u.id}`, { method: "PATCH", body: { ...f, email: undefined, group_ids: gids } });
      const r = await api<S<"UserCreated">>("/users", { method: "POST", body: { ...f, is_active: undefined, group_ids: gids } });
      onPassword(r.initial_password);
      return r;
    },
    { success: u ? "Gespeichert." : "Benutzer angelegt.", invalidate: [["users"], ["groups"], ["user", u?.id ?? ""]] },
  );
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const id = u?.id ?? "neu";
  return (
    <FormDialog
      wide
      trigger={
        u ? (
          <Button variant="ghost" size="sm" aria-label={`${u.first_name} ${u.last_name} bearbeiten`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <UserPlus /> Benutzer anlegen
          </Button>
        )
      }
      title={u ? `${u.first_name} ${u.last_name}` : "Benutzer anlegen"}
      submitLabel="Speichern"
      pending={save.isPending}
      onSubmit={() => save.mutateAsync()}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vorname" htmlFor={`u-fn-${id}`} required>
          <Input id={`u-fn-${id}`} value={f.first_name} onChange={set("first_name")} />
        </Field>
        <Field label="Nachname" htmlFor={`u-ln-${id}`} required>
          <Input id={`u-ln-${id}`} value={f.last_name} onChange={set("last_name")} />
        </Field>
        <Field label="E-Mail" htmlFor={`u-em-${id}`} required>
          <Input id={`u-em-${id}`} type="email" value={f.email} onChange={set("email")} disabled={!!u} />
        </Field>
        <Field label="Rolle" htmlFor={`u-r-${id}`}>
          <select id={`u-r-${id}`} className={selectClass} value={f.role} onChange={set("role")}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Abteilung" htmlFor={`u-d-${id}`}>
          <Input id={`u-d-${id}`} value={f.department} onChange={set("department")} />
        </Field>
        <Field label="Funktion" htmlFor={`u-j-${id}`}>
          <Input id={`u-j-${id}`} value={f.job_title} onChange={set("job_title")} />
        </Field>
      </div>
      {u && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />
          Konto aktiv
        </label>
      )}
      <GroupPicker value={gids} onChange={setGroups} legend="Gruppen (bestimmen die lesbaren Sammlungen)" />
    </FormDialog>
  );
}

function Users() {
  const lp = useListParams();
  const groups = useGroups();
  const [pw, setPw] = useState<string | null>(null);
  const query = { q: lp.get("q"), role: lp.get("role"), group_id: lp.get("group_id"), page: lp.page, per_page: 25 };
  const users = useList<User>("users", "/users", query);
  const reset = useAction((id: string) => api<S<"UserCreated">>(`/users/${id}/reset-password`, { method: "POST" }), {
    onSuccess: (r) => setPw(r.initial_password),
  });
  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Name",
      primary: true,
      cell: (u) => (
        <span>
          <span className="block font-medium">
            {u.first_name} {u.last_name}
          </span>
          <span className="block text-xs text-muted-foreground">{u.email}</span>
        </span>
      ),
    },
    {
      key: "role",
      header: "Rolle",
      cell: (u) => (
        <span className="flex flex-wrap gap-1">
          <ToneBadge tone={u.role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[u.role]}</ToneBadge>
          {u.is_demo && <ToneBadge tone="info">Demo</ToneBadge>}
          {!u.is_active && <ToneBadge tone="danger">Deaktiviert</ToneBadge>}
        </span>
      ),
    },
    { key: "dep", header: "Abteilung", hideOnMobile: true, cell: (u) => u.department },
    { key: "login", header: "Letzte Anmeldung", hideOnMobile: true, cell: (u) => (u.last_login_at ? relative(u.last_login_at) : "nie") },
    {
      key: "act",
      header: <span className="sr-only">Aktionen</span>,
      align: "right",
      cell: (u) => (
        <span className="flex justify-end gap-1">
          <UserForm u={u} onPassword={setPw} />
          <Button variant="ghost" size="sm" aria-label="Passwort zurücksetzen" onClick={() => reset.mutate(u.id)}>
            <KeyRound />
          </Button>
        </span>
      ),
    },
  ];
  return (
    <>
      <PageHeader title="Benutzer" description="Konten, Rollen und Gruppenzugehörigkeit. Rollen steuern Funktionen, Gruppen steuern Inhalte." actions={<UserForm onPassword={setPw} />} />
      <Toolbar>
        <SearchBox value={query.q} onChange={(v) => lp.set({ q: v })} placeholder="Name oder E-Mail" />
        <FilterSelect label="Rolle" value={query.role} onChange={(v) => lp.set({ role: v })} options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} />
        <FilterSelect label="Gruppe" value={query.group_id} onChange={(v) => lp.set({ group_id: v })} options={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))} />
      </Toolbar>
      <QueryView query={users}>
        {(d) => (
          <>
            <DataTable columns={columns} rows={d.items ?? []} rowKey={(r) => r.id} caption="Benutzer" />
            <Pagination page={lp.page} total={d.total} totalPages={totalPages(d)} onPage={(p) => lp.set({ page: p }, false)} />
          </>
        )}
      </QueryView>
      <InitialPassword pw={pw} onClose={() => setPw(null)} />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Users />
    </Suspense>
  );
}
