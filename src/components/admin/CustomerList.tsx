import { useMemo, useState, useEffect } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Users, MapPin, ShoppingCart, Wallet, TrendingUp, CalendarDays, UserCheck, UserX, Activity, Download, Clock, Zap, Search, Phone, Ban, CheckCircle, UserPlus, Eye, ChevronLeft, ChevronRight, BadgeCheck, MessageCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { whatsappChatLink } from "@/lib/appLinks";
import { buildBulkWhatsAppQueue, personalizeBulkWhatsAppMessage, WHATSAPP_MESSAGE_TEMPLATES } from "@/lib/bulkWhatsApp";
import { format, subDays, formatDistanceToNow, differenceInDays, differenceInHours } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { csvSerializeRows } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import WhatsAppChatButton from "@/components/admin/WhatsAppChatButton";
import SavedWhatsAppMessages from "@/components/admin/SavedWhatsAppMessages";
import PendingWhatsAppMessagesButton from "@/components/admin/PendingWhatsAppMessagesButton";

interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  mobile_number: string | null;
  local_body_id: string | null;
  ward_number: number | null;
  local_body_name?: string | null;
  local_body_type?: string | null;
  district_name?: string | null;
  created_at?: string;
  last_login_at?: string | null;
  is_blocked?: boolean;
  is_verified?: boolean;
  referred_by?: string | null;
  referrer_name?: string | null;
  customer_id?: string | null;
}

interface OrderSummary {
  user_id: string;
  order_count: number;
  total_spent: number;
  last_order_date: string | null;
}

interface WalletSummary {
  user_id: string;
  balance: number;
}

interface SearchHistorySummary {
  user_id: string;
  search_count: number;
  recent_searches: string[];
  last_search_at: string | null;
}

interface CustomerListProps {
  customers: Profile[];
  orderSummaries?: Map<string, OrderSummary>;
  walletSummaries?: Map<string, WalletSummary>;
  onRefresh?: () => void;
}

type ActivityFilter = "all" | "active" | "inactive" | "new" | "never_ordered" | "blocked";
type InactivePeriod = "7" | "30" | "60" | "90";

const CustomerList = ({ customers, orderSummaries, walletSummaries, onRefresh }: CustomerListProps) => {
  const [filterPanchayath, setFilterPanchayath] = useState("all");
  const [filterWard, setFilterWard] = useState("all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [inactivePeriod, setInactivePeriod] = useState<InactivePeriod>("30");
  const [searchHistories, setSearchHistories] = useState<Map<string, SearchHistorySummary>>(new Map());
  const [searchDetailOpen, setSearchDetailOpen] = useState(false);
  const [searchDetailUser, setSearchDetailUser] = useState<{ userId: string; name: string } | null>(null);
  const [searchDetailData, setSearchDetailData] = useState<{ query: string; result_count: number | null; created_at: string }[]>([]);
  const [searchDetailLoading, setSearchDetailLoading] = useState(false);
  const { toast } = useToast();

  const openSearchDetail = async (userId: string, name: string) => {
    setSearchDetailUser({ userId, name });
    setSearchDetailOpen(true);
    setSearchDetailLoading(true);
    const { data } = await supabase
      .from("customer_search_history")
      .select("search_query, result_count, created_at")
      .eq("customer_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    setSearchDetailData(
      (data ?? []).map((d: any) => ({ query: d.search_query, result_count: d.result_count, created_at: d.created_at }))
    );
    setSearchDetailLoading(false);
  };

  // Toggle customer block status
  const toggleBlock = async (userId: string, currentBlocked: boolean) => {
    const { error } = await supabase
      .from("profiles")
      .update({ is_blocked: !currentBlocked })
      .eq("user_id", userId);
    
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: !currentBlocked ? "Customer blocked" : "Customer unblocked" });
      onRefresh?.();
    }
  };
  const [mobileSearch, setMobileSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(new Set());
  const [bulkMessageOpen, setBulkMessageOpen] = useState(false);
  const [bulkMessage, setBulkMessage] = useState(WHATSAPP_MESSAGE_TEMPLATES[0].text("{{name}}"));
  const [bulkRecipients, setBulkRecipients] = useState<(Profile & { whatsappDigits: string })[]>([]);
  const [bulkSkippedCount, setBulkSkippedCount] = useState(0);
  const [bulkRecipientIndex, setBulkRecipientIndex] = useState(0);
  const [bulkCurrentOpened, setBulkCurrentOpened] = useState(false);

  // Fetch search histories for all customers
  useEffect(() => {
    const fetchSearchHistories = async () => {
      const customerIds = customers.map(c => c.user_id);
      if (customerIds.length === 0) return;

      const { data } = await supabase
        .from('customer_search_history')
        .select('customer_user_id, search_query, created_at')
        .in('customer_user_id', customerIds)
        .order('created_at', { ascending: false });

      if (data) {
        const map = new Map<string, SearchHistorySummary>();
        data.forEach((row: any) => {
          const existing = map.get(row.customer_user_id);
          if (existing) {
            existing.search_count++;
            if (existing.recent_searches.length < 5 && !existing.recent_searches.includes(row.search_query)) {
              existing.recent_searches.push(row.search_query);
            }
          } else {
            map.set(row.customer_user_id, {
              user_id: row.customer_user_id,
              search_count: 1,
              recent_searches: [row.search_query],
              last_search_at: row.created_at,
            });
          }
        });
        setSearchHistories(map);
      }
    };
    fetchSearchHistories();
  }, [customers]);

  // Classify customers by activity
  const classifyCustomer = (c: Profile): "active" | "inactive" | "new" | "never_ordered" => {
    const o = orderSummaries?.get(c.user_id);
    if (!o || o.order_count === 0) {
      // New = signed up within last 7 days and never ordered
      const joinedDate = c.created_at ? new Date(c.created_at) : null;
      if (joinedDate && joinedDate >= subDays(new Date(), 7)) return "new";
      return "never_ordered";
    }
    if (o.last_order_date) {
      const lastOrder = new Date(o.last_order_date);
      const cutoff = subDays(new Date(), Number(inactivePeriod));
      return lastOrder >= cutoff ? "active" : "inactive";
    }
    return "inactive";
  };

  // Get unique panchayaths with counts
  const panchayathStats = useMemo(() => {
    const map = new Map<string, { name: string; type: string; count: number }>();
    customers.forEach((c) => {
      const key = c.local_body_id ?? "__none";
      const existing = map.get(key);
      if (existing) existing.count++;
      else map.set(key, { name: c.local_body_name ?? "Unknown", type: c.local_body_type ?? "", count: 1 });
    });
    return map;
  }, [customers]);

  const panchayathOptions = useMemo(() => {
    const opts: { id: string; name: string; type: string }[] = [];
    const seen = new Set<string>();
    customers.forEach((c) => {
      if (c.local_body_id && !seen.has(c.local_body_id)) {
        seen.add(c.local_body_id);
        opts.push({ id: c.local_body_id, name: c.local_body_name ?? "Unknown", type: c.local_body_type ?? "" });
      }
    });
    return opts.sort((a, b) => a.name.localeCompare(b.name));
  }, [customers]);

  const wardOptions = useMemo(() => {
    const wards = new Set<number>();
    customers.forEach((c) => {
      if (c.ward_number != null) {
        if (filterPanchayath === "all" || c.local_body_id === filterPanchayath) wards.add(c.ward_number);
      }
    });
    return Array.from(wards).sort((a, b) => a - b);
  }, [customers, filterPanchayath]);

  // Filter and sort
  const filtered = useMemo(() => {
    let result = customers.filter((c) => {
      // Mobile number search filter
      if (mobileSearch.trim()) {
        const normalizedSearch = mobileSearch.replace(/\D/g, "");
        const normalizedMobile = (c.mobile_number ?? "").replace(/\D/g, "");
        if (!normalizedMobile.includes(normalizedSearch)) return false;
      }
      if (filterPanchayath !== "all" && c.local_body_id !== filterPanchayath) return false;
      if (filterWard !== "all" && String(c.ward_number) !== filterWard) return false;
      if (activityFilter === "blocked") {
        if (!c.is_blocked) return false;
      } else if (activityFilter !== "all") {
        const status = classifyCustomer(c);
        if (activityFilter !== status) return false;
      }
      return true;
    });

    result.sort((a, b) => {
      const oA = orderSummaries?.get(a.user_id);
      const oB = orderSummaries?.get(b.user_id);
      const wA = walletSummaries?.get(a.user_id);
      const wB = walletSummaries?.get(b.user_id);
      switch (sortBy) {
        case "newest": return (b.created_at ?? "").localeCompare(a.created_at ?? "");
        case "oldest": return (a.created_at ?? "").localeCompare(b.created_at ?? "");
        case "most_orders": return (oB?.order_count ?? 0) - (oA?.order_count ?? 0);
        case "highest_spent": return (oB?.total_spent ?? 0) - (oA?.total_spent ?? 0);
        case "highest_wallet": return (wB?.balance ?? 0) - (wA?.balance ?? 0);
        case "last_active": return (oB?.last_order_date ?? "").localeCompare(oA?.last_order_date ?? "");
        case "last_login": return (b.last_login_at ?? "").localeCompare(a.last_login_at ?? "");
        default: return 0;
      }
    });
    return result;
  }, [customers, filterPanchayath, filterWard, sortBy, activityFilter, inactivePeriod, orderSummaries, walletSummaries, mobileSearch]);

  // Reset page on filter change
  useMemo(() => { setCurrentPage(1); }, [filterPanchayath, filterWard, sortBy, activityFilter, mobileSearch]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginatedCustomers = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const currentPageSelected = paginatedCustomers.length > 0 && paginatedCustomers.every((customer) => selectedCustomerIds.has(customer.user_id));

  const toggleCustomerSelection = (userId: string, selected: boolean) => {
    setSelectedCustomerIds((previous) => {
      const next = new Set(previous);
      if (selected) next.add(userId);
      else next.delete(userId);
      return next;
    });
  };

  const togglePageSelection = (selected: boolean) => {
    setSelectedCustomerIds((previous) => {
      const next = new Set(previous);
      paginatedCustomers.forEach((customer) => {
        if (selected) next.add(customer.user_id);
        else next.delete(customer.user_id);
      });
      return next;
    });
  };

  const beginBulkMessaging = () => {
    const { recipients, skippedCount } = buildBulkWhatsAppQueue(Array.from(selectedCustomerIds), customers);
    if (recipients.length === 0) {
      toast({ title: "No WhatsApp numbers available", description: "Select customers with valid mobile numbers to continue.", variant: "destructive" });
      return;
    }
    setBulkRecipients(recipients);
    setBulkSkippedCount(skippedCount);
    setBulkRecipientIndex(0);
    setBulkCurrentOpened(false);
    setBulkMessageOpen(true);
  };

  const advanceBulkRecipient = () => {
    const currentRecipient = bulkRecipients[bulkRecipientIndex];
    if (!currentRecipient) return;
    setSelectedCustomerIds((previous) => {
      const next = new Set(previous);
      next.delete(currentRecipient.user_id);
      return next;
    });
    if (bulkRecipientIndex >= bulkRecipients.length - 1) {
      setBulkMessageOpen(false);
      setBulkRecipients([]);
      return;
    }
    setBulkRecipientIndex((index) => index + 1);
    setBulkCurrentOpened(false);
  };

  // Activity counts (respecting location filters)
  const activityCounts = useMemo(() => {
    const locationFiltered = customers.filter((c) => {
      if (filterPanchayath !== "all" && c.local_body_id !== filterPanchayath) return false;
      if (filterWard !== "all" && String(c.ward_number) !== filterWard) return false;
      return true;
    });
    const counts = { all: locationFiltered.length, active: 0, inactive: 0, new: 0, never_ordered: 0, blocked: 0 };
    locationFiltered.forEach((c) => {
      if (c.is_blocked) counts.blocked++;
      const status = classifyCustomer(c);
      counts[status]++;
    });
    return counts;
  }, [customers, filterPanchayath, filterWard, inactivePeriod, orderSummaries]);

  // Aggregate stats for filtered view
  const stats = useMemo(() => {
    let totalOrders = 0, totalRevenue = 0, activeCustomers = 0, totalWalletBalance = 0;
    filtered.forEach((c) => {
      const o = orderSummaries?.get(c.user_id);
      const w = walletSummaries?.get(c.user_id);
      if (o) {
        totalOrders += o.order_count;
        totalRevenue += o.total_spent;
        if (o.order_count > 0) activeCustomers++;
      }
      if (w) totalWalletBalance += w.balance;
    });
    return { totalOrders, totalRevenue, activeCustomers, totalWalletBalance };
  }, [filtered, orderSummaries, walletSummaries]);

  // Recent activity stats
  const recentActivity = useMemo(() => {
    const now = new Date();
    let today = 0, last7 = 0, last30 = 0;
    const recentCustomers: { name: string; ago: string; amount: number }[] = [];

    customers.forEach((c) => {
      const o = orderSummaries?.get(c.user_id);
      if (!o?.last_order_date) return;
      const lastDate = new Date(o.last_order_date);
      const days = differenceInDays(now, lastDate);
      if (days === 0) today++;
      if (days <= 7) last7++;
      if (days <= 30) last30++;
    });

    // Get 5 most recent customers
    const sortedByRecent = [...customers]
      .filter((c) => orderSummaries?.get(c.user_id)?.last_order_date)
      .sort((a, b) => {
        const dA = orderSummaries?.get(a.user_id)?.last_order_date ?? "";
        const dB = orderSummaries?.get(b.user_id)?.last_order_date ?? "";
        return dB.localeCompare(dA);
      })
      .slice(0, 5);

    sortedByRecent.forEach((c) => {
      const o = orderSummaries?.get(c.user_id)!;
      recentCustomers.push({
        name: c.full_name ?? "Unknown",
        ago: formatDistanceToNow(new Date(o.last_order_date!), { addSuffix: true }),
        amount: o.total_spent,
      });
    });

    return { today, last7, last30, recentCustomers };
  }, [customers, orderSummaries]);

  const topPanchayaths = useMemo(() => {
    return Array.from(panchayathStats.entries())
      .filter(([key]) => key !== "__none")
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6);
  }, [panchayathStats]);

  const fmt = (n: number) => n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : `₹${n.toFixed(0)}`;

  const getRelativeTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    const hours = differenceInHours(new Date(), date);
    if (hours < 1) return "Just now";
    if (hours < 24) return `${hours}h ago`;
    const days = differenceInDays(new Date(), date);
    if (days < 7) return `${days}d ago`;
    if (days < 30) return `${Math.floor(days / 7)}w ago`;
    return format(date, "dd MMM");
  };

  const getStatusBadge = (c: Profile) => {
    const status = classifyCustomer(c);
    switch (status) {
      case "active": return <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-0 text-[10px]">Active</Badge>;
      case "inactive": return <Badge className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-0 text-[10px]">Inactive</Badge>;
      case "new": return <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-0 text-[10px]">New</Badge>;
      case "never_ordered": return <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-0 text-[10px]">Never Ordered</Badge>;
    }
  };

  const exportCSV = () => {
    const headers = ["#", "Name", "Mobile", "Status", "Joined", "Last Login", "Orders", "Total Spent", "Last Order", "Search Count", "Recent Searches", "Wallet", "Panchayath", "Ward"];
    const rows = filtered.map((c, i) => {
      const o = orderSummaries?.get(c.user_id);
      const w = walletSummaries?.get(c.user_id);
      const sh = searchHistories.get(c.user_id);
      return [
        i + 1,
        c.full_name ?? "",
        c.mobile_number ?? "",
        classifyCustomer(c),
        c.created_at ? format(new Date(c.created_at), "dd MMM yyyy") : "",
        c.last_login_at ? format(new Date(c.last_login_at), "dd MMM yyyy HH:mm") : "Never",
        o?.order_count ?? 0,
        o?.total_spent?.toFixed(0) ?? "0",
        o?.last_order_date ? format(new Date(o.last_order_date), "dd MMM yyyy") : "",
        sh?.search_count ?? 0,
        sh?.recent_searches.slice(0, 5).join("; ") ?? "",
        w?.balance?.toFixed(0) ?? "0",
        c.local_body_name ?? "",
        c.ward_number ?? "",
      ];
    });
    const csv = csvSerializeRows([headers, ...rows]);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `customers_${activityFilter}_${format(new Date(), "yyyyMMdd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Analytics Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Total Customers
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{filtered.length}</p>
            {filtered.length !== customers.length && <p className="text-[10px] text-muted-foreground">of {customers.length}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <ShoppingCart className="h-3.5 w-3.5" /> Total Orders
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{stats.totalOrders}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5" /> Total Revenue
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{fmt(stats.totalRevenue)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" /> Active Buyers
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{stats.activeCustomers}</p>
            <p className="text-[10px] text-muted-foreground">
              {filtered.length > 0 ? ((stats.activeCustomers / filtered.length) * 100).toFixed(0) : 0}% of filtered
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" /> Wallet Balance
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold">{fmt(stats.totalWalletBalance)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity Tracker */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" /> Recent Order Activity
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="flex items-center gap-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-emerald-600">{recentActivity.today}</p>
                <p className="text-[10px] text-muted-foreground">Today</p>
              </div>
              <div className="h-8 w-px bg-border" />
              <div className="text-center">
                <p className="text-2xl font-bold text-blue-600">{recentActivity.last7}</p>
                <p className="text-[10px] text-muted-foreground">Last 7 days</p>
              </div>
              <div className="h-8 w-px bg-border" />
              <div className="text-center">
                <p className="text-2xl font-bold text-amber-600">{recentActivity.last30}</p>
                <p className="text-[10px] text-muted-foreground">Last 30 days</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" /> Latest Customer Orders
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {recentActivity.recentCustomers.length > 0 ? (
              <div className="space-y-1.5">
                {recentActivity.recentCustomers.map((rc, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="font-medium truncate max-w-[140px]">{rc.name}</span>
                    <span className="text-muted-foreground">{rc.ago}</span>
                    <Badge variant="outline" className="font-mono text-[10px]">₹{rc.amount.toFixed(0)}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No recent orders</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Activity Status Tabs */}
      <Card>
        <CardContent className="p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <Activity className="h-4 w-4" /> Activity Report
            </div>
            <Tabs value={activityFilter} onValueChange={(v) => setActivityFilter(v as ActivityFilter)}>
              <TabsList className="h-8">
                <TabsTrigger value="all" className="text-xs h-7 px-3">
                  All <Badge variant="outline" className="ml-1 text-[10px] px-1.5">{activityCounts.all}</Badge>
                </TabsTrigger>
                <TabsTrigger value="active" className="text-xs h-7 px-3">
                  <UserCheck className="h-3 w-3 mr-1" /> Active <Badge className="ml-1 text-[10px] px-1.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-0">{activityCounts.active}</Badge>
                </TabsTrigger>
                <TabsTrigger value="inactive" className="text-xs h-7 px-3">
                  <UserX className="h-3 w-3 mr-1" /> Inactive <Badge className="ml-1 text-[10px] px-1.5 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-0">{activityCounts.inactive}</Badge>
                </TabsTrigger>
                <TabsTrigger value="new" className="text-xs h-7 px-3">
                  New <Badge className="ml-1 text-[10px] px-1.5 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-0">{activityCounts.new}</Badge>
                </TabsTrigger>
                <TabsTrigger value="never_ordered" className="text-xs h-7 px-3">
                  Never Ordered <Badge className="ml-1 text-[10px] px-1.5 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-0">{activityCounts.never_ordered}</Badge>
                </TabsTrigger>
                <TabsTrigger value="blocked" className="text-xs h-7 px-3">
                  <Ban className="h-3 w-3 mr-1" /> Blocked <Badge className="ml-1 text-[10px] px-1.5 bg-destructive/10 text-destructive border-0">{activityCounts.blocked}</Badge>
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {(activityFilter === "inactive" || activityFilter === "all") && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Inactive if no order in:</span>
                <Select value={inactivePeriod} onValueChange={(v) => setInactivePeriod(v as InactivePeriod)}>
                  <SelectTrigger className="w-24 h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">7 days</SelectItem>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="60">60 days</SelectItem>
                    <SelectItem value="90">90 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <Button variant="outline" size="sm" className="ml-auto h-7 text-xs gap-1" onClick={exportCSV}>
              <Download className="h-3 w-3" /> Export CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Top Panchayaths */}
      {topPanchayaths.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
          {topPanchayaths.map(([key, val]) => (
            <Card
              key={key}
              className={`cursor-pointer transition-colors ${filterPanchayath === key ? "border-primary bg-primary/5" : "hover:border-primary/50"}`}
              onClick={() => { setFilterPanchayath(filterPanchayath === key ? "all" : key); setFilterWard("all"); }}
            >
              <CardHeader className="pb-1 pt-3 px-3">
                <CardTitle className="text-[10px] font-medium text-muted-foreground flex items-center gap-1 truncate">
                  <MapPin className="h-3 w-3 shrink-0" /> {val.name}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 pb-3">
                <p className="text-lg font-bold">{val.count}</p>
                <p className="text-[10px] text-muted-foreground">{val.type}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">Panchayath:</span>
          <Select value={filterPanchayath} onValueChange={(v) => { setFilterPanchayath(v); setFilterWard("all"); }}>
            <SelectTrigger className="w-48"><SelectValue placeholder="All" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Panchayaths</SelectItem>
              {panchayathOptions.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name} ({p.type})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">Ward:</span>
          <Select value={filterWard} onValueChange={setFilterWard}>
            <SelectTrigger className="w-32"><SelectValue placeholder="All" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Wards</SelectItem>
              {wardOptions.map((w) => (
                <SelectItem key={w} value={String(w)}>Ward {w}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">Sort:</span>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="most_orders">Most Orders</SelectItem>
              <SelectItem value="highest_spent">Highest Spent</SelectItem>
              <SelectItem value="highest_wallet">Highest Wallet</SelectItem>
              <SelectItem value="last_active">Last Active</SelectItem>
              <SelectItem value="last_login">Last Login</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground"><Phone className="h-3.5 w-3.5 inline" /></span>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search mobile..."
              value={mobileSearch}
              onChange={(e) => setMobileSearch(e.target.value)}
              className="w-40 h-9 pl-8 text-sm"
            />
          </div>
        </div>
        {(filterPanchayath !== "all" || filterWard !== "all" || activityFilter !== "all" || mobileSearch.trim()) && (
          <Badge variant="secondary" className="cursor-pointer" onClick={() => { setFilterPanchayath("all"); setFilterWard("all"); setActivityFilter("all"); setMobileSearch(""); }}>
            Clear all filters ✕
          </Badge>
        )}
        <Badge variant="outline" className="ml-auto">{filtered.length} customers</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-y py-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id="select-customer-page"
            checked={currentPageSelected}
            onCheckedChange={(checked) => togglePageSelection(checked === true)}
            aria-label="Select all customers on this page"
          />
          <Label htmlFor="select-customer-page" className="text-sm">Select this page</Label>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedCustomerIds(new Set(filtered.map((customer) => customer.user_id)))}>
          Select all filtered ({filtered.length})
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={selectedCustomerIds.size === 0} onClick={() => setSelectedCustomerIds(new Set())}>
          Clear selection
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <PendingWhatsAppMessagesButton />
<span className="text-sm text-muted-foreground">{selectedCustomerIds.size} selected</span>
          <Button type="button" size="sm" disabled={selectedCustomerIds.size === 0} onClick={beginBulkMessaging}>
            <MessageCircle className="mr-2 h-4 w-4" /> Message selected
          </Button>
        </div>
      </div>

      {/* Mobile: tap-to-expand cards */}
      <div className="space-y-2 md:hidden">
        {paginatedCustomers.map((c) => {
          const o = orderSummaries?.get(c.user_id);
          const w = walletSummaries?.get(c.user_id);
          const sh = searchHistories.get(c.user_id);
          return (
            <details key={c.id} className={`group rounded-lg border bg-card ${c.is_blocked ? "border-destructive/40" : ""}`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {c.is_blocked && <Ban className="h-3.5 w-3.5 shrink-0 text-destructive" />}
                    <span className="truncate">{c.full_name ?? "—"}</span>
                    {c.is_verified && <span title="Verified" className="inline-flex shrink-0"><BadgeCheck className="h-4 w-4 fill-blue-500 text-card-foreground" /></span>}
                  </div>
                  <div className="text-xs text-muted-foreground">{c.mobile_number ?? "—"}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Checkbox
                    checked={selectedCustomerIds.has(c.user_id)}
                    onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}
                    onCheckedChange={(checked) => toggleCustomerSelection(c.user_id, checked === true)}
                    aria-label={`Select ${c.full_name ?? "customer"}`}
                  />
                  <WhatsAppChatButton name={c.full_name} mobile={c.mobile_number} userType="Customer" />
                  {getStatusBadge(c)}
                  <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
                </div>
              </summary>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t p-3 text-xs">
                {c.customer_id && <div className="col-span-2 font-mono text-primary">{c.customer_id}</div>}
                <div><span className="text-muted-foreground">Joined</span><div>{c.created_at ? format(new Date(c.created_at), "dd MMM yyyy") : "—"}</div></div>
                <div><span className="text-muted-foreground">Last login</span><div>{c.last_login_at ? getRelativeTime(c.last_login_at) : "Never"}</div></div>
                <div><span className="text-muted-foreground">Orders</span><div>{o?.order_count ?? 0}</div></div>
                <div><span className="text-muted-foreground">Total spent</span><div>{o && o.total_spent > 0 ? `₹${o.total_spent.toFixed(0)}` : "—"}</div></div>
                <div><span className="text-muted-foreground">Wallet</span><div>₹{(w?.balance ?? 0).toFixed(0)}</div></div>
                <div><span className="text-muted-foreground">Last order</span><div>{o?.last_order_date ? getRelativeTime(o.last_order_date) : "—"}</div></div>
                <div><span className="text-muted-foreground">Panchayath</span><div>{c.local_body_name ?? "—"}</div></div>
                <div><span className="text-muted-foreground">Ward</span><div>{c.ward_number ?? "—"}</div></div>
                {c.referred_by && <div className="col-span-2 text-muted-foreground">Referred{c.referrer_name ? ` by ${c.referrer_name}` : ""}</div>}
                <div className="col-span-2 flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <Switch checked={!c.is_blocked} onCheckedChange={() => toggleBlock(c.user_id, c.is_blocked ?? false)} />
                    <span>{c.is_blocked ? "Blocked" : "Active"}</span>
                  </div>
                  {sh && (
                    <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => openSearchDetail(c.user_id, c.full_name ?? "Unknown")}>
                      <Eye className="h-3 w-3" /> Searches ({sh.search_count})
                    </Button>
                  )}
                </div>
              </div>
            </details>
          );
        })}
        {filtered.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No customers found</p>}
      </div>

      {/* Table */}
      <div className="admin-table-wrap hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Checkbox
                  checked={currentPageSelected}
                  onCheckedChange={(checked) => togglePageSelection(checked === true)}
                  aria-label="Select all customers on this page"
                />
              </TableHead>
              <TableHead>#</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Mobile</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>Last Login</TableHead>
              <TableHead className="text-center">Orders</TableHead>
              <TableHead className="text-right">Total Spent</TableHead>
              <TableHead>Last Order</TableHead>
              <TableHead>Search History</TableHead>
              <TableHead className="text-right">Wallet</TableHead>
              <TableHead>Panchayath</TableHead>
              <TableHead>Ward</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedCustomers.map((c, i) => {
              const o = orderSummaries?.get(c.user_id);
              const w = walletSummaries?.get(c.user_id);
              const sh = searchHistories.get(c.user_id);
              return (
                <TableRow key={c.id} className={c.is_blocked ? "bg-destructive/5" : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={selectedCustomerIds.has(c.user_id)}
                      onCheckedChange={(checked) => toggleCustomerSelection(c.user_id, checked === true)}
                      aria-label={`Select ${c.full_name ?? "customer"}`}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{(currentPage - 1) * pageSize + i + 1}</TableCell>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-1.5">
                      {c.is_blocked && <Ban className="h-3.5 w-3.5 text-destructive" />}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span>{c.full_name ?? "—"}</span>
                          {c.is_verified && <span title="Verified" className="inline-flex shrink-0"><BadgeCheck className="h-4 w-4 fill-blue-500 text-card-foreground" /></span>}
                        </div>
                        {c.customer_id && <div className="text-[10px] font-mono text-primary">{c.customer_id}</div>}
                      </div>
                      {c.referred_by && (
                        <Badge className="text-[9px] px-1.5 py-0 bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400 border-0 gap-0.5">
                          <UserPlus className="h-2.5 w-2.5" />
                          {c.referrer_name ? `Ref: ${c.referrer_name}` : "Referred"}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell><div className="flex items-center gap-1">{c.mobile_number ?? "—"}<WhatsAppChatButton name={c.full_name} mobile={c.mobile_number} userType="Customer" /></div></TableCell>
                  <TableCell>{getStatusBadge(c)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch 
                        checked={!c.is_blocked}
                        onCheckedChange={() => toggleBlock(c.user_id, c.is_blocked ?? false)}
                      />
                      {c.is_blocked ? (
                        <Badge variant="destructive" className="text-[10px]">Blocked</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-200">Active</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {c.created_at ? (
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        {format(new Date(c.created_at), "dd MMM yyyy")}
                      </span>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {c.last_login_at ? (
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground">{getRelativeTime(c.last_login_at)}</span>
                        <span className="text-[10px]">{format(new Date(c.last_login_at), "dd MMM, HH:mm")}</span>
                      </div>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-muted-foreground">Never</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    {o && o.order_count > 0 ? (
                      <Badge variant="secondary">{o.order_count}</Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">0</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {o && o.total_spent > 0 ? `₹${o.total_spent.toFixed(0)}` : "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {o?.last_order_date ? (
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground">{getRelativeTime(o.last_order_date)}</span>
                        <span className="text-[10px]">{format(new Date(o.last_order_date), "dd MMM yyyy")}</span>
                      </div>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {sh ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs px-2"
                        onClick={() => openSearchDetail(c.user_id, c.full_name ?? "Unknown")}
                      >
                        <Eye className="h-3 w-3" />
                        <Badge variant="secondary" className="text-[10px]">{sh.search_count}</Badge>
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {w && w.balance > 0 ? (
                      <Badge variant="outline" className="font-mono">₹{w.balance.toFixed(0)}</Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">₹0</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {c.local_body_name ? (
                      <span className="text-xs">{c.local_body_name} <span className="text-muted-foreground">({c.local_body_type})</span></span>
                    ) : "—"}
                  </TableCell>
                  <TableCell>{c.ward_number ?? "—"}</TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={15} className="text-center text-muted-foreground py-8">No customers found</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {filtered.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage(currentPage - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let page: number;
              if (totalPages <= 5) page = i + 1;
              else if (currentPage <= 3) page = i + 1;
              else if (currentPage >= totalPages - 2) page = totalPages - 4 + i;
              else page = currentPage - 2 + i;
              return (
                <Button key={page} variant={currentPage === page ? "default" : "outline"} size="sm" className="w-8 h-8 p-0" onClick={() => setCurrentPage(page)}>
                  {page}
                </Button>
              );
            })}
            <Button variant="outline" size="sm" disabled={currentPage === totalPages} onClick={() => setCurrentPage(currentPage + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Show</span>
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setCurrentPage(1); }}>
              <SelectTrigger className="w-20 h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[10, 25, 50, 100].map((s) => <SelectItem key={s} value={String(s)}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <span>of {filtered.length} customers</span>
          </div>
        </div>
      )}

      <Dialog open={bulkMessageOpen} onOpenChange={setBulkMessageOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4" />
              Message customers on WhatsApp
            </DialogTitle>
          </DialogHeader>
          {bulkRecipients[bulkRecipientIndex] && (
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="font-medium">{bulkRecipients[bulkRecipientIndex].full_name || "Customer"}</p>
                <p className="text-sm text-muted-foreground">{bulkRecipients[bulkRecipientIndex].mobile_number}</p>
                <p className="text-xs text-muted-foreground">
                  Customer {bulkRecipientIndex + 1} of {bulkRecipients.length}
                  {bulkSkippedCount > 0 ? ` · ${bulkSkippedCount} selected without a valid WhatsApp number will be skipped` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {WHATSAPP_MESSAGE_TEMPLATES.map((template) => (
                  <Button key={template.label} type="button" size="sm" variant="outline" onClick={() => setBulkMessage(template.text("{{name}}"))}>
                    {template.label}
                  </Button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bulk-whatsapp-message">Message</Label>
                <Textarea id="bulk-whatsapp-message" rows={5} value={bulkMessage} onChange={(event) => setBulkMessage(event.target.value)} />
                <p className="text-xs text-muted-foreground"><code>{"{{name}}"}</code> is replaced with each customer's name. WhatsApp opens one chat at a time; press send there.</p>
              </div>
              <SavedWhatsAppMessages message={bulkMessage} onUse={setBulkMessage} />
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="outline" onClick={() => setBulkMessageOpen(false)}>Stop</Button>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={advanceBulkRecipient}>Skip customer</Button>
              {!bulkCurrentOpened ? (
                <Button
                  type="button"
                  disabled={!bulkMessage.trim() || !bulkRecipients[bulkRecipientIndex]}
                  onClick={() => {
                    const recipient = bulkRecipients[bulkRecipientIndex];
                    if (!recipient) return;
                    const personalized = personalizeBulkWhatsAppMessage(bulkMessage.trim(), recipient.full_name);
                    window.open(whatsappChatLink(recipient.whatsappDigits, personalized), "_blank", "noopener");
                    setBulkCurrentOpened(true);
                  }}
                >
                  <MessageCircle className="mr-2 h-4 w-4" /> Open WhatsApp
                </Button>
              ) : (
                <Button type="button" onClick={advanceBulkRecipient}>
                  {bulkRecipientIndex === bulkRecipients.length - 1 ? "Finish" : "Next customer"}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Search History Detail Dialog */}
      <Dialog open={searchDetailOpen} onOpenChange={setSearchDetailOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Search className="h-4 w-4" />
              Search History — {searchDetailUser?.name}
            </DialogTitle>
          </DialogHeader>
          {searchDetailLoading ? (
            <div className="text-center py-8 text-muted-foreground text-sm">Loading...</div>
          ) : searchDetailData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No search history found</div>
          ) : (
            <ScrollArea className="max-h-[400px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Search Query</TableHead>
                    <TableHead className="text-center">Results</TableHead>
                    <TableHead>Date & Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {searchDetailData.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="text-muted-foreground text-xs">{idx + 1}</TableCell>
                      <TableCell className="font-medium text-sm">{item.query}</TableCell>
                      <TableCell className="text-center">
                        {item.result_count != null ? (
                          <Badge variant="outline" className="text-[10px]">{item.result_count}</Badge>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {format(new Date(item.created_at), "dd MMM yyyy, HH:mm")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CustomerList;
