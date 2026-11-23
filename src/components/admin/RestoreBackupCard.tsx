import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Upload, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { BACKUP_TABLES } from "@/lib/databaseBackup";

type Parsed = { created_at?: string; tables: Record<string, any[]> };
type Res = { table: string; rows: number; error?: string };
const CHUNK = 500;

async function upsertTable(table: string, rows: any[]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await (supabase.from(table as any) as any).upsert(rows.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
  }
}

const RestoreBackupCard = () => {
  const [file, setFile] = useState<Parsed | null>(null);
  const [name, setName] = useState("");
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [results, setResults] = useState<Res[]>([]);

  const pick = async (f?: File) => {
    if (!f) return;
    try {
      const p = JSON.parse(await f.text());
      if (!p?.tables || typeof p.tables !== "object") throw new Error();
      setFile(p); setName(f.name); setResults([]);
    } catch { toast.error("This is not a valid Pennyekart backup file"); }
  };

  const tables = file ? BACKUP_TABLES.filter((t) => Array.isArray(file.tables[t]) && file.tables[t].length) : [];
  const totalRows = tables.reduce((s, t) => s + file!.tables[t].length, 0);

  const restore = async () => {
    if (!file) return;
    if (window.prompt(`Restore ${totalRows.toLocaleString()} rows into ${tables.length} tables? Existing rows with the same ID will be overwritten. Type RESTORE to continue.`) !== "RESTORE") return;
    setRunning(true); setDone(0);
    // Multi-pass so tables that depend on others succeed after their parents load.
    let pending: string[] = [...tables];
    const errs: Record<string, string> = {};
    const ok: Res[] = [];
    for (let pass = 0; pass < 4 && pending.length; pass++) {
      const next: string[] = [];
      for (const t of pending) {
        try { await upsertTable(t, file.tables[t]); ok.push({ table: t, rows: file.tables[t].length }); setDone((d) => d + 1); delete errs[t]; }
        catch (e: any) { errs[t] = e.message; next.push(t); }
      }
      if (next.length === pending.length) break;
      pending = next;
    }
    const all = [...ok, ...Object.entries(errs).map(([table, error]) => ({ table, rows: 0, error }))];
    setResults(all); setRunning(false);
    const failed = Object.keys(errs).length;
    failed ? toast.error(`Restore finished, ${failed} tables failed`) : toast.success("Backup restored");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Restore from backup file</CardTitle>
        <CardDescription>Upload a backup file downloaded from this page. Existing records with the same ID are updated; missing ones are added. Nothing is deleted.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <input type="file" accept="application/json,.json" disabled={running} onChange={(e) => pick(e.target.files?.[0])} className="block text-sm" />
        {file && (
          <div className="text-sm space-y-1">
            <p><b>{name}</b></p>
            <p className="text-muted-foreground">Created: {file.created_at ? new Date(file.created_at).toLocaleString() : "unknown"} · {tables.length} tables · {totalRows.toLocaleString()} rows</p>
            <p className="flex items-center gap-1 text-destructive"><AlertTriangle className="h-3 w-3" /> Take a fresh backup before restoring.</p>
          </div>
        )}
        <Button onClick={restore} disabled={!file || running || !tables.length} variant="destructive">
          <Upload className="mr-2 h-4 w-4" />{running ? "Restoring…" : "Restore Backup"}
        </Button>
        {(running || results.length > 0) && tables.length > 0 && <Progress value={(done / tables.length) * 100} />}
        {results.filter((r) => r.error).map((r) => (
          <p key={r.table} className="text-xs text-destructive">{r.table}: {r.error}</p>
        ))}
        {results.length > 0 && <p className="text-sm text-muted-foreground">{results.filter((r) => !r.error).length} tables restored.</p>}
      </CardContent>
    </Card>
  );
};
export default RestoreBackupCard;
