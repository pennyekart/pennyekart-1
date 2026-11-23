import { useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Download, HardDrive, AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { fetchAllRowsInBatches } from "@/lib/fetchAllRowsInBatches";
import { BACKUP_TABLES, backupFileName } from "@/lib/databaseBackup";
import RestoreBackupCard from "@/components/admin/RestoreBackupCard";

type Result = { table: string; rows: number; error?: string };

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const DatabaseBackupPage = () => {
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [ready, setReady] = useState<{ blob: Blob; name: string } | null>(null);

  const run = async () => {
    setRunning(true); setDone(0); setResults([]); setReady(null);
    const data: Record<string, unknown[]> = {};
    const res: Result[] = [];
    for (const table of BACKUP_TABLES) {
      try {
        const rows = await fetchAllRowsInBatches<unknown>((from, to) =>
          (supabase.from(table as any).select("*") as any).range(from, to));
        data[table] = rows;
        res.push({ table, rows: rows.length });
      } catch (e: any) {
        res.push({ table, rows: 0, error: e?.message ?? "Failed" });
      }
      setDone((d) => d + 1);
      setResults([...res]);
    }
    const payload = { app: "Pennyekart", created_at: new Date().toISOString(), tables: data };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const name = backupFileName();
    setReady({ blob, name });
    downloadBlob(blob, name);
    setRunning(false);
    const failed = res.filter((r) => r.error).length;
    toast.success(failed ? `Backup saved, ${failed} tables failed` : "Backup downloaded");
  };

  const total = results.reduce((s, r) => s + r.rows, 0);

  return (
    <AdminLayout>
      <div className="space-y-4 max-w-3xl">
        <h1 className="text-2xl font-bold flex items-center gap-2"><HardDrive className="h-6 w-6" /> Database Backup</h1>
        <Card>
          <CardHeader>
            <CardTitle>Download full backup</CardTitle>
            <CardDescription>
              Saves all Pennyekart data (orders, customers, products, wallets, settings…) as one file on this computer.
              Keep it somewhere safe — it contains private customer information.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button onClick={run} disabled={running}>
                <Download className="mr-2 h-4 w-4" />{running ? "Backing up…" : "Download Full Backup"}
              </Button>
              {ready && !running && (
                <Button variant="outline" onClick={() => downloadBlob(ready.blob, ready.name)}>Download again</Button>
              )}
            </div>
            {(running || results.length > 0) && (
              <div className="space-y-2">
                <Progress value={(done / BACKUP_TABLES.length) * 100} />
                <p className="text-sm text-muted-foreground">{done} / {BACKUP_TABLES.length} tables · {total.toLocaleString()} rows</p>
              </div>
            )}
          </CardContent>
        </Card>
        {results.length > 0 && (
          <Card>
            <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
              {results.map((r) => (
                <div key={r.table} className="flex items-center justify-between gap-2 border-b py-1">
                  <span className="flex items-center gap-1 truncate">
                    {r.error ? <AlertTriangle className="h-3 w-3 text-destructive" /> : <CheckCircle2 className="h-3 w-3 text-primary" />}
                    {r.table}
                  </span>
                  <span className={r.error ? "text-destructive text-xs" : "text-muted-foreground"}>{r.error ? "failed" : r.rows}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <RestoreBackupCard />
        <p className="text-xs text-muted-foreground">
          Tip: take a backup once a week. Login passwords and secret keys are not included.
        </p>
      </div>
    </AdminLayout>
  );
};
export default DatabaseBackupPage;
