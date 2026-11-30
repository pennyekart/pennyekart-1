import { useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { markDeletionRequestMatches, normalizeDeletionMobile } from "@/lib/deletionRequests";

type Req = {
  id: string; full_name: string; mobile: string; email: string | null; reason: string | null;
  status: string; admin_notes: string | null; handled_at: string | null; created_at: string;
  registered?: boolean;
};
const STATUSES = ["pending", "processing", "completed", "rejected"];

const DeletionRequestsPage = () => {
  const { user } = useAuth();
  const [rows, setRows] = useState<Req[]>([]);
  const [filter, setFilter] = useState("pending");
  const [edit, setEdit] = useState<Req | null>(null);
  const [status, setStatus] = useState("pending");
  const [notes, setNotes] = useState("");
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const load = async () => {
    let q = supabase.from("account_deletion_requests").select("*").order("created_at", { ascending: false });
    if (filter !== "all" && filter !== "unmatched") q = q.eq("status", filter);
    const { data, error } = await q;
    if (error) { toast.error(error.message); setRows([]); return; }
    const requests = (data as Req[]) ?? [];
    if (!requests.length) { setRows([]); return; }

    const mobiles = Array.from(new Set(requests.map((request) => normalizeDeletionMobile(request.mobile)).filter((mobile) => mobile.length === 10)));
    const { data: matches, error: matchError } = await supabase.rpc("match_deletion_request_mobiles", { _mobiles: mobiles });
    if (matchError) { toast.error("Could not verify account matches"); setRows([]); return; }
    const classified = markDeletionRequestMatches(requests, matches ?? []);
    setRows(filter === "unmatched" ? classified.filter((request) => !request.registered) : classified);
  };
  useEffect(() => { load(); }, [filter]);

  const unmatchedRows = rows.filter((request) => !request.registered);

  const removeUnmatched = async () => {
    if (!unmatchedRows.length) return;
    setCleaning(true);
    const { data, error } = await supabase.rpc("delete_unmatched_deletion_requests", {
      _request_ids: unmatchedRows.map((request) => request.id),
    });
    setCleaning(false);
    if (error) { toast.error("Could not remove unmatched requests"); return; }
    toast.success(`${data ?? 0} unmatched request${data === 1 ? "" : "s"} removed`);
    setCleanupOpen(false);
    await load();
  };

  const save = async () => {
    if (!edit) return;
    const { error } = await supabase.from("account_deletion_requests").update({
      status, admin_notes: notes.trim() || null, handled_by: user?.id ?? null,
      handled_at: status === "pending" ? null : new Date().toISOString(),
    }).eq("id", edit.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Request updated");
    setEdit(null); load();
  };

  return (
    <AdminLayout>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Deletion Requests</h1>
          <p className="text-sm text-muted-foreground">Check the account match and verify the requester’s identity before deleting an account.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="destructive" disabled={!unmatchedRows.length || cleaning} onClick={() => setCleanupOpen(true)}>
            <Trash2 className="mr-2 h-4 w-4" /> Remove unmatched ({unmatchedRows.length})
          </Button>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="unmatched">Unregistered / spam</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{s.replace(/_/g, " ")}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Date</TableHead><TableHead>Name</TableHead><TableHead>Mobile</TableHead>
            <TableHead>Email</TableHead><TableHead>Reason</TableHead><TableHead>Account</TableHead><TableHead>Status</TableHead><TableHead />
          </TableRow></TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{new Date(r.created_at).toLocaleDateString()}</TableCell>
                <TableCell>{r.full_name}</TableCell>
                <TableCell>{r.mobile}</TableCell>
                <TableCell>{r.email ?? "—"}</TableCell>
                <TableCell className="max-w-xs truncate">{r.reason ?? "—"}</TableCell>
                <TableCell><Badge variant={r.registered ? "outline" : "destructive"}>{r.registered ? "Registered" : "Unmatched"}</Badge></TableCell>
                <TableCell><Badge variant={r.status === "completed" ? "default" : "secondary"}>{r.status.replace(/_/g, " ")}</Badge></TableCell>
                <TableCell><Button size="sm" variant="outline" onClick={() => { setEdit(r); setStatus(r.status); setNotes(r.admin_notes ?? ""); }}>Update</Button></TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No requests</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Update request</DialogTitle></DialogHeader>
          {edit && <div className="space-y-3 text-sm">
            <p><b>{edit.full_name}</b> · {edit.mobile}</p>
            {edit.reason && <p className="text-muted-foreground">{edit.reason}</p>}
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s.replace(/_/g, " ")}</SelectItem>)}</SelectContent>
            </Select>
            <Textarea placeholder="Admin notes" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
          </div>}
          <DialogFooter><Button onClick={save}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={cleanupOpen} onOpenChange={(open) => !cleaning && setCleanupOpen(open)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Remove unmatched requests?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This removes the {unmatchedRows.length} unmatched request{unmatchedRows.length === 1 ? "" : "s"} currently shown. Registered requests will stay in the list.</p>
          <DialogFooter>
            <Button variant="outline" disabled={cleaning} onClick={() => setCleanupOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={cleaning} onClick={removeUnmatched}>{cleaning ? "Removing…" : "Remove unmatched"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default DeletionRequestsPage;
