
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatCurrency, type AnalyticsSummary, type CurrencyCode } from "@gaming-club/shared";
import { apiFetch } from "./api";
import { connectRealtime } from "./socket";
import { useAppStore } from "./store";

type User = { id: string; username: string; fullName: string; role: "admin" | "staff" };
type LoginResponse = { token: string; user: User };
type Device = { id: string; name: string; type: "PS5" | "PS4" | "PC"; station_number: number; status: "available" | "in_use" | "reserved"; current_session_id: string | null; is_enabled: boolean; hourly_rate_override: string | null };
type LiveSession = { id: string; device_id: string; player_name: string; status: "active" | "paused"; started_at: string; total_charge: number };
type ClosedSession = { id: string; player_name: string; total_charge: string; ended_at: string };
type Product = { id: string; name: string; category: string; unit_price: string; stock_quantity: number; is_active?: boolean };
type Staff = { id: string; username: string; full_name: string; role: "admin" | "staff"; is_active: boolean };
type Station = { id: string; name: string; type: "PS5" | "PS4" | "PC"; station_number: number; status: "available" | "in_use" | "reserved"; is_enabled: boolean; hourly_rate_override: string | null; has_active_session: boolean };
type Settings = { currencyCode: CurrencyCode; defaultHourlyRate: number; dayPricingEnabled: boolean; nightPricingEnabled: boolean; pricingProfile: { night_hourly_rate: string; weekend_hourly_rate: string; night_starts_at: string; night_ends_at: string } };
type Toast = { id: number; tone: "success" | "error"; message: string };

type View = "ops" | "admin";
type Section = "staff" | "stations" | "products" | "settings";

const keys = { devices: ["devices"], live: ["live"], closed: ["closed"], products: ["products"], summary: ["summary"], logs: ["logs"], staff: ["staff"], stations: ["stations"], adminProducts: ["adminProducts"], settings: ["settings"] };

export function App() {
  const { user, setUser } = useAppStore();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("ops");
  const [section, setSection] = useState<Section>("staff");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [staffModal, setStaffModal] = useState<Staff | null | "create">(null);
  const [stationModal, setStationModal] = useState<Station | null | "create">(null);
  const [productModal, setProductModal] = useState<Product | null | "create">(null);
  const [confirm, setConfirm] = useState<null | { kind: "staff" | "station" | "product"; id: string; label: string }>(null);

  useEffect(() => {
    const raw = localStorage.getItem("gc_user");
    if (raw) setUser(JSON.parse(raw));
  }, [setUser]);

  useEffect(() => {
    if (!user) return;
    const socket = connectRealtime(() => queryClient.invalidateQueries());
    return () => socket.close();
  }, [queryClient, user]);

  const toast = (tone: Toast["tone"], message: string) => {
    const id = Date.now();
    setToasts((v) => [...v, { id, tone, message }]);
    window.setTimeout(() => setToasts((v) => v.filter((t) => t.id !== id)), 2500);
  };

  const devices = useQuery({ queryKey: keys.devices, queryFn: () => apiFetch("/devices") as Promise<Device[]>, enabled: !!user, refetchInterval: 15000 });
  const live = useQuery({ queryKey: keys.live, queryFn: () => apiFetch("/sessions/active") as Promise<LiveSession[]>, enabled: !!user, refetchInterval: 5000 });
  const closed = useQuery({ queryKey: keys.closed, queryFn: () => apiFetch("/sessions/recent-completed") as Promise<ClosedSession[]>, enabled: !!user, refetchInterval: 10000 });
  const products = useQuery({ queryKey: keys.products, queryFn: () => apiFetch("/pos/products") as Promise<Product[]>, enabled: !!user });
  const summary = useQuery({ queryKey: keys.summary, queryFn: () => apiFetch("/analytics/summary") as Promise<AnalyticsSummary>, enabled: !!user, refetchInterval: 15000 });
  const logs = useQuery({ queryKey: keys.logs, queryFn: () => apiFetch("/analytics/logs") as Promise<Array<{ id: string; action: string; full_name: string; created_at: string }>>, enabled: user?.role === "admin" });
  const adminStaff = useQuery({ queryKey: keys.staff, queryFn: () => apiFetch("/admin/staff") as Promise<Staff[]>, enabled: user?.role === "admin" && view === "admin" });
  const adminStations = useQuery({ queryKey: keys.stations, queryFn: () => apiFetch("/admin/stations") as Promise<Station[]>, enabled: user?.role === "admin" && view === "admin" });
  const adminProducts = useQuery({ queryKey: keys.adminProducts, queryFn: () => apiFetch("/admin/products") as Promise<Product[]>, enabled: user?.role === "admin" && view === "admin" });
  const settings = useQuery({ queryKey: keys.settings, queryFn: () => apiFetch("/admin/settings") as Promise<Settings>, enabled: user?.role === "admin" });
  const currency = settings.data?.currencyCode ?? "MAD";
  const byDevice = useMemo(() => new Map((live.data ?? []).map((s) => [s.device_id, s])), [live.data]);

  const refresh = () => queryClient.invalidateQueries();
  const money = (value: number) => formatCurrency(value, currency);

  async function removeConfirmed() {
    if (!confirm) return;
    const path = { staff: `/admin/staff/${confirm.id}`, station: `/admin/stations/${confirm.id}`, product: `/admin/products/${confirm.id}` }[confirm.kind];
    try {
      await apiFetch(path, { method: "DELETE" });
      toast("success", `${confirm.label} deleted`);
      setConfirm(null);
      refresh();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Delete failed");
    }
  }

  if (!user) return <LoginScreen onLoggedIn={setUser} />;

  return (
    <main className="min-h-screen px-4 py-4 md:px-8 md:py-8">
      <ToastStack toasts={toasts} />
      <div className="mx-auto max-w-[1600px]">
        <header className="mb-6 flex flex-col gap-4 rounded-[32px] border border-white/10 bg-white/5 px-6 py-5 backdrop-blur md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-display text-sm uppercase tracking-[0.4em] text-aqua">Arena Control</p>
            <h1 className="font-display text-5xl uppercase leading-none text-ink md:text-7xl">{view === "admin" ? "Admin Panel" : "Gaming Club Console"}</h1>
            <p className="mt-2 max-w-2xl text-sm text-steel">{view === "admin" ? "Staff, stations, products, and pricing controls." : "Live session timers, floor operations, product sales, and revenue visibility."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {user.role === "admin" && <div className="rounded-full border border-white/10 bg-black/20 p-1"><button className={`rounded-full px-4 py-2 text-sm ${view === "ops" ? "bg-aqua text-black font-bold" : "text-steel"}`} onClick={() => setView("ops")}>Operations</button><button className={`rounded-full px-4 py-2 text-sm ${view === "admin" ? "bg-ember text-black font-bold" : "text-steel"}`} onClick={() => setView("admin")}>Admin</button></div>}
            <div className="rounded-full border border-white/10 bg-black/20 px-4 py-2 text-sm">{user.fullName} � {user.role}</div>
            <button className="rounded-full bg-ember px-4 py-2 text-sm font-bold text-black" onClick={() => { localStorage.removeItem("gc_token"); localStorage.removeItem("gc_user"); setUser(null); }}>Sign out</button>
          </div>
        </header>
        {view === "ops" ? (
          <>
            <section className="mb-6 grid gap-4 md:grid-cols-5">
              <MetricCard label="Revenue Today" value={money(summary.data?.revenueToday ?? 0)} accent="text-ember" />
              <MetricCard label="Active Sessions" value={`${summary.data?.activeSessions ?? 0}`} accent="text-aqua" />
              <MetricCard label="Available Devices" value={`${summary.data?.availableDevices ?? 0}`} accent="text-lime" />
              <MetricCard label="Low Stock" value={`${summary.data?.lowStockCount ?? 0}`} accent="text-amber-200" />
              <MetricCard label="Peak Hour" value={summary.data?.peakHourLabel ?? "--"} accent="text-white" />
            </section>
            <div className="grid-shell">
              <section className="space-y-6">
                <div className="panel p-6">
                  <div className="mb-5"><h2 className="font-display text-3xl uppercase tracking-wide">Device Floor</h2><p className="text-sm text-steel">Start, pause, resume, or stop sessions without leaving the board.</p></div>
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {(devices.data ?? []).map((device) => <DeviceCard key={device.id} device={device} session={byDevice.get(device.id)} currency={currency} onRefresh={refresh} toast={toast} />)}
                  </div>
                </div>
                {user.role === "admin" && <div className="panel p-6"><h2 className="font-display text-3xl uppercase tracking-wide">Staff Activity</h2><div className="mt-4 space-y-3">{(logs.data ?? []).map((log) => <div key={log.id} className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3"><div><div className="font-semibold">{log.action}</div><div className="text-sm text-steel">{log.full_name ?? "System"}</div></div><div className="text-sm text-steel">{new Date(log.created_at).toLocaleString()}</div></div>)}</div></div>}
              </section>
              <section className="space-y-6">
                <POSPanel products={products.data ?? []} sessions={closed.data ?? []} currency={currency} onRefresh={refresh} toast={toast} />
                <div className="panel p-6"><h2 className="font-display text-3xl uppercase tracking-wide">Operations Notes</h2><ul className="mt-4 space-y-3 text-sm text-steel"><li>Prices are formatted globally in Moroccan Dirham by default.</li><li>Only one active or paused session can exist per device.</li><li>Completed sessions remain visible at the POS until checked out.</li></ul></div>
              </section>
            </div>
          </>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
            <aside className="panel p-4"><p className="px-3 pb-3 text-xs uppercase tracking-[0.3em] text-steel">Admin Navigation</p><div className="space-y-2">{(["staff","stations","products","settings"] as Section[]).map((item) => <button key={item} className={`w-full rounded-2xl px-4 py-3 text-left text-sm ${section === item ? "bg-white text-black font-bold" : "bg-black/20 text-steel"}`} onClick={() => setSection(item)}>{item === "staff" ? "Staff Management" : item === "stations" ? "Station Management" : item === "products" ? "Product Management" : "Pricing Settings"}</button>)}</div></aside>
            <section className="panel p-6">
              {section === "staff" && <AdminTable title="Staff Management" action="Add Staff" onAction={() => setStaffModal("create")} headers={["Name","Username","Role","Status","Actions"]} rows={(adminStaff.data ?? []).map((row) => [row.full_name, row.username, row.role, row.is_active ? "Enabled" : "Disabled", <div key={row.id} className="flex gap-2"><button className="rounded-full border border-white/10 px-3 py-1" onClick={() => setStaffModal(row)}>Edit</button>{row.role !== "admin" ? <button className="rounded-full bg-red-300 px-3 py-1 text-black" onClick={() => setConfirm({ kind: "staff", id: row.id, label: row.full_name })}>Delete</button> : <span className="px-3 py-1 text-steel">Protected</span>}</div>])} />}
              {section === "stations" && <AdminTable title="Station Management" action="Add Station" onAction={() => setStationModal("create")} headers={["Station","Type","Price","Status","Actions"]} rows={(adminStations.data ?? []).map((row) => [`${row.name} #${row.station_number}`, row.type, row.hourly_rate_override ? money(Number(row.hourly_rate_override)) : "Default", row.is_enabled ? (row.has_active_session ? "Active session" : "Enabled") : "Disabled", <div key={row.id} className="flex gap-2"><button className="rounded-full border border-white/10 px-3 py-1" onClick={() => setStationModal(row)}>Edit</button><button className="rounded-full bg-red-300 px-3 py-1 text-black" onClick={() => setConfirm({ kind: "station", id: row.id, label: row.name })}>Delete</button></div>])} />}
              {section === "products" && <AdminTable title="Product Management" action="Add Product" onAction={() => setProductModal("create")} headers={["Name","Category","Price","Stock","Actions"]} rows={(adminProducts.data ?? []).map((row) => [row.name, row.category, money(Number(row.unit_price)), `${row.stock_quantity}${row.is_active === false ? " � disabled" : ""}`, <div key={row.id} className="flex gap-2"><button className="rounded-full border border-white/10 px-3 py-1" onClick={() => setProductModal(row)}>Edit</button><button className="rounded-full bg-red-300 px-3 py-1 text-black" onClick={() => setConfirm({ kind: "product", id: row.id, label: row.name })}>Delete</button></div>])} />}
              {section === "settings" && settings.data && <SettingsPanel settings={settings.data} onSubmit={async (payload) => { try { await apiFetch("/admin/settings", { method: "PUT", body: JSON.stringify(payload) }); toast("success", "Settings saved"); refresh(); } catch (e) { toast("error", e instanceof Error ? e.message : "Settings save failed"); } }} />}
            </section>
          </div>
        )}
      </div>
      {staffModal && <StaffModal initial={staffModal === "create" ? null : staffModal} onClose={() => setStaffModal(null)} onSubmit={async (payload) => { try { await apiFetch(staffModal === "create" ? "/admin/staff" : `/admin/staff/${staffModal.id}`, { method: staffModal === "create" ? "POST" : "PUT", body: JSON.stringify(payload) }); toast("success", staffModal === "create" ? "Staff added" : "Staff updated"); setStaffModal(null); refresh(); } catch (e) { toast("error", e instanceof Error ? e.message : "Save failed"); } }} />}
      {stationModal && <StationModal initial={stationModal === "create" ? null : stationModal} onClose={() => setStationModal(null)} onSubmit={async (payload) => { try { await apiFetch(stationModal === "create" ? "/admin/stations" : `/admin/stations/${stationModal.id}`, { method: stationModal === "create" ? "POST" : "PUT", body: JSON.stringify(payload) }); toast("success", stationModal === "create" ? "Station saved" : "Station updated"); setStationModal(null); refresh(); } catch (e) { toast("error", e instanceof Error ? e.message : "Save failed"); } }} />}
      {productModal && <ProductModal initial={productModal === "create" ? null : productModal} onClose={() => setProductModal(null)} onSubmit={async (payload) => { try { await apiFetch(productModal === "create" ? "/admin/products" : `/admin/products/${productModal.id}`, { method: productModal === "create" ? "POST" : "PUT", body: JSON.stringify(payload) }); toast("success", productModal === "create" ? "Product saved" : "Product updated"); setProductModal(null); refresh(); } catch (e) { toast("error", e instanceof Error ? e.message : "Save failed"); } }} />}
      {confirm && <ConfirmModal title={`Delete ${confirm.label}?`} onClose={() => setConfirm(null)} onConfirm={removeConfirmed} />}
    </main>
  );
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: (user: User) => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  return <main className="flex min-h-screen items-center justify-center px-4"><div className="panel w-full max-w-md p-8"><p className="font-display text-sm uppercase tracking-[0.4em] text-aqua">Club Access</p><h1 className="mt-2 font-display text-5xl uppercase">Operator Login</h1><p className="mt-2 text-sm text-steel">Use the seeded admin/admin123 or staff/staff123 credentials.</p><form className="mt-8 space-y-4" onSubmit={async (event) => { event.preventDefault(); setError(""); try { const response = await apiFetch("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }) as LoginResponse; localStorage.setItem("gc_token", response.token); localStorage.setItem("gc_user", JSON.stringify(response.user)); onLoggedIn(response.user); } catch (caught) { setError(caught instanceof Error ? caught.message : "Login failed"); } }}><label className="block text-sm"><span className="mb-2 block text-steel">Username</span><input className="input" value={username} onChange={(e) => setUsername(e.target.value)} /></label><label className="block text-sm"><span className="mb-2 block text-steel">Password</span><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error ? <p className="text-sm text-red-300">{error}</p> : null}<button className="w-full rounded-2xl bg-ember px-4 py-3 font-bold text-black">Enter dashboard</button></form></div></main>;
}

function MetricCard({ label, value, accent }: { label: string; value: string; accent: string }) { return <div className="metric-card"><div className="text-xs uppercase tracking-[0.3em] text-steel">{label}</div><div className={`mt-3 font-display text-4xl uppercase ${accent}`}>{value}</div></div>; }
function ToastStack({ toasts }: { toasts: Toast[] }) { return <div className="fixed right-4 top-4 z-50 space-y-2">{toasts.map((t) => <div key={t.id} className={`rounded-2xl px-4 py-3 text-sm shadow-panel ${t.tone === "success" ? "bg-lime text-black" : "bg-red-300 text-black"}`}>{t.message}</div>)}</div>; }
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-sm"><span className="mb-2 block text-steel">{label}</span>{children}</label>; }
function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) { return <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"><div className="panel w-full max-w-2xl p-6"><div className="mb-5 flex items-center justify-between"><h3 className="font-display text-4xl uppercase">{title}</h3><button className="rounded-full border border-white/10 px-3 py-1" onClick={onClose}>Close</button></div>{children}</div></div>; }
function DeviceCard({ device, session, currency, onRefresh, toast }: { device: Device; session?: LiveSession; currency: CurrencyCode; onRefresh: () => void; toast: (tone: Toast["tone"], message: string) => void }) {
  const [playerName, setPlayerName] = useState("");
  const badge = !device.is_enabled ? "bg-white/10 text-steel" : device.status === "in_use" ? "bg-ember/15 text-ember" : device.status === "reserved" ? "bg-aqua/15 text-aqua" : "bg-lime/15 text-lime";
  const run = async (path: string) => { try { await apiFetch(path, { method: "POST" }); onRefresh(); } catch (e) { toast("error", e instanceof Error ? e.message : "Action failed"); } };
  return <div className="rounded-[28px] border border-white/10 bg-black/20 p-5"><div className="flex items-start justify-between gap-3"><div><div className="font-display text-3xl uppercase leading-none">{device.name}</div><div className="mt-1 text-sm text-steel">{device.type} � Station {device.station_number}</div><div className="mt-2 text-xs uppercase tracking-[0.2em] text-steel">{device.hourly_rate_override ? `${formatCurrency(Number(device.hourly_rate_override), currency)} / hour` : "Default pricing"}</div></div><span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] ${badge}`}>{device.is_enabled ? device.status.replace("_", " ") : "disabled"}</span></div>{session ? <div className="mt-5 space-y-3"><div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><div className="text-sm text-steel">{session.player_name}</div><div className="font-display text-2xl uppercase">{formatCurrency(session.total_charge, currency)}</div><div className="text-xs uppercase tracking-[0.2em] text-steel">{session.status}</div></div><div className="grid grid-cols-2 gap-3">{session.status === "active" ? <button type="button" className="rounded-2xl border border-white/10 px-4 py-3 text-sm" onClick={() => run(`/sessions/${session.id}/pause`)}>Pause</button> : <button type="button" className="rounded-2xl border border-white/10 px-4 py-3 text-sm" onClick={() => run(`/sessions/${session.id}/resume`)}>Resume</button>}<button type="button" className="rounded-2xl bg-ember px-4 py-3 text-sm font-bold text-black" onClick={() => run(`/sessions/${session.id}/stop`)}>Stop</button></div></div> : <form className="mt-5 space-y-3" onSubmit={async (e) => { e.preventDefault(); if (!playerName.trim() || !device.is_enabled) return; try { await apiFetch("/sessions/start", { method: "POST", body: JSON.stringify({ deviceId: device.id, playerName }) }); setPlayerName(""); onRefresh(); } catch (err) { toast("error", err instanceof Error ? err.message : "Session start failed"); } }}><input className="input disabled:opacity-40" disabled={!device.is_enabled} placeholder={device.is_enabled ? "Player name" : "Station disabled"} value={playerName} onChange={(e) => setPlayerName(e.target.value)} /><button disabled={!device.is_enabled} className="w-full rounded-2xl bg-lime px-4 py-3 text-sm font-bold text-black disabled:opacity-40">Start session</button></form>}</div>;
}

function POSPanel({ products, sessions, currency, onRefresh, toast }: { products: Product[]; sessions: ClosedSession[]; currency: CurrencyCode; onRefresh: () => void; toast: (tone: Toast["tone"], message: string) => void }) {
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "wallet">("cash");
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const chosen = sessions.find((s) => s.id === selectedSessionId);
  const total = (chosen ? Number(chosen.total_charge) : 0) + products.reduce((sum, p) => sum + (cart[p.id] ?? 0) * Number(p.unit_price), 0);
  return <div className="panel p-6"><h2 className="font-display text-3xl uppercase tracking-wide">POS Desk</h2><div className="mt-5 rounded-[24px] border border-white/10 bg-black/20 p-4"><label className="mb-4 block text-sm"><span className="mb-2 block text-steel">Attach completed session</span><select className="input" value={selectedSessionId} onChange={(e) => setSelectedSessionId(e.target.value)}><option value="">No session</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.player_name} � {formatCurrency(Number(s.total_charge), currency)}</option>)}</select></label><div className="space-y-3">{products.map((p) => <div key={p.id} className="flex items-center justify-between rounded-2xl border border-white/10 px-4 py-3"><div><div className="font-semibold">{p.name}</div><div className="text-sm text-steel">{p.category} � {formatCurrency(Number(p.unit_price), currency)} � stock {p.stock_quantity}</div></div><div className="flex items-center gap-3"><button type="button" className="h-9 w-9 rounded-full border border-white/10" onClick={() => setCart((state) => ({ ...state, [p.id]: Math.max((state[p.id] ?? 0) - 1, 0) }))}>-</button><span className="w-4 text-center">{cart[p.id] ?? 0}</span><button type="button" className="h-9 w-9 rounded-full border border-white/10" onClick={() => setCart((state) => ({ ...state, [p.id]: (state[p.id] ?? 0) + 1 }))}>+</button></div></div>)}</div><div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto]"><select className="input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as "cash" | "card" | "wallet")}><option value="cash">Cash</option><option value="card">Card</option><option value="wallet">Wallet</option></select><button className="rounded-2xl bg-aqua px-5 py-3 font-bold text-black" onClick={async () => { try { const items = Object.entries(cart).filter(([, q]) => q > 0).map(([productId, quantity]) => ({ productId, quantity })); await apiFetch("/pos/checkout", { method: "POST", body: JSON.stringify({ paymentMethod, sessionId: selectedSessionId || undefined, items }) }); setCart({}); setSelectedSessionId(""); onRefresh(); toast("success", "Checkout completed"); } catch (e) { toast("error", e instanceof Error ? e.message : "Checkout failed"); } }}>Checkout {formatCurrency(total, currency)}</button></div></div></div>;
}

function AdminTable({ title, action, onAction, headers, rows }: { title: string; action: string; onAction: () => void; headers: string[]; rows: ReactNode[][] }) {
  return <div><div className="mb-5 flex items-end justify-between gap-4"><div><h2 className="font-display text-4xl uppercase">{title}</h2><p className="text-sm text-steel">Protected admin-only controls.</p></div><button className="rounded-2xl bg-ember px-4 py-3 font-bold text-black" onClick={onAction}>{action}</button></div><div className="overflow-hidden rounded-[24px] border border-white/10"><table className="min-w-full text-sm"><thead className="bg-white/5 text-steel"><tr>{headers.map((h) => <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className="border-t border-white/10 bg-black/15">{row.map((cell, j) => <td key={j} className="px-4 py-4 align-top">{cell}</td>)}</tr>)}</tbody></table></div></div>;
}

function StaffModal({ initial, onClose, onSubmit }: { initial: Staff | null; onClose: () => void; onSubmit: (payload: { fullName: string; username: string; role: "admin" | "staff"; isActive: boolean; password?: string }) => void }) {
  const [fullName, setFullName] = useState(initial?.full_name ?? ""); const [username, setUsername] = useState(initial?.username ?? ""); const [role, setRole] = useState<"admin" | "staff">(initial?.role ?? "staff"); const [isActive, setIsActive] = useState(initial?.is_active ?? true); const [password, setPassword] = useState("");
  return <Modal title={initial ? "Edit Staff" : "Add Staff"} onClose={onClose}><form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit({ fullName, username, role, isActive, password: password || undefined }); }}><Field label="Full name"><input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field><Field label="Username"><input className="input" value={username} onChange={(e) => setUsername(e.target.value)} /></Field><Field label="Role"><select className="input" value={role} onChange={(e) => setRole(e.target.value as "admin" | "staff")}><option value="staff">Staff</option><option value="admin">Admin</option></select></Field><Field label="Password"><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={initial ? "Leave blank to keep current" : "Minimum 6 characters"} /></Field><label className="flex items-center gap-3 text-sm text-steel"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />Account enabled</label><button className="rounded-2xl bg-ember px-4 py-3 font-bold text-black">Save staff member</button></form></Modal>;
}

function StationModal({ initial, onClose, onSubmit }: { initial: Station | null; onClose: () => void; onSubmit: (payload: { name: string; type: "PS5" | "PS4" | "PC"; stationNumber: number; hourlyRateOverride?: number | null; isEnabled?: boolean }) => void }) {
  const [name, setName] = useState(initial?.name ?? ""); const [type, setType] = useState<"PS5" | "PS4" | "PC">(initial?.type ?? "PS5"); const [stationNumber, setStationNumber] = useState(initial?.station_number ?? 1); const [hourlyRate, setHourlyRate] = useState(initial?.hourly_rate_override ?? ""); const [isEnabled, setIsEnabled] = useState(initial?.is_enabled ?? true);
  return <Modal title={initial ? "Edit Station" : "Add Station"} onClose={onClose}><form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit({ name, type, stationNumber, hourlyRateOverride: hourlyRate === "" ? null : Number(hourlyRate), isEnabled }); }}><Field label="Station name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Type"><select className="input" value={type} onChange={(e) => setType(e.target.value as "PS5" | "PS4" | "PC")}><option>PS5</option><option>PS4</option><option>PC</option></select></Field><Field label="Station number"><input className="input" type="number" value={stationNumber} onChange={(e) => setStationNumber(Number(e.target.value))} /></Field><Field label="Hourly price"><input className="input" type="number" step="0.01" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} placeholder="Leave blank for default" /></Field><label className="flex items-center gap-3 text-sm text-steel"><input type="checkbox" checked={isEnabled} onChange={(e) => setIsEnabled(e.target.checked)} />Station enabled</label><button className="rounded-2xl bg-ember px-4 py-3 font-bold text-black">Save station</button></form></Modal>;
}

function ProductModal({ initial, onClose, onSubmit }: { initial: Product | null; onClose: () => void; onSubmit: (payload: { name: string; category: string; unitPrice: number; stockQuantity: number; isActive?: boolean }) => void }) {
  const [name, setName] = useState(initial?.name ?? ""); const [category, setCategory] = useState(initial?.category ?? "Drink"); const [unitPrice, setUnitPrice] = useState(initial?.unit_price ?? ""); const [stockQuantity, setStockQuantity] = useState(initial?.stock_quantity ?? 0); const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  return <Modal title={initial ? "Edit Product" : "Add Product"} onClose={onClose}><form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit({ name, category, unitPrice: Number(unitPrice), stockQuantity, isActive }); }}><Field label="Product name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Category"><input className="input" value={category} onChange={(e) => setCategory(e.target.value)} /></Field><Field label="Price"><input className="input" type="number" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} /></Field><Field label="Stock"><input className="input" type="number" value={stockQuantity} onChange={(e) => setStockQuantity(Number(e.target.value))} /></Field><label className="flex items-center gap-3 text-sm text-steel"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />Product enabled</label><button className="rounded-2xl bg-ember px-4 py-3 font-bold text-black">Save product</button></form></Modal>;
}

function SettingsPanel({ settings, onSubmit }: { settings: Settings; onSubmit: (payload: { currencyCode: CurrencyCode; defaultHourlyRate: number; dayPricingEnabled: boolean; nightPricingEnabled: boolean; nightHourlyRate: number; weekendHourlyRate: number; nightStartsAt: string; nightEndsAt: string }) => void }) {
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(settings.currencyCode); const [defaultHourlyRate, setDefaultHourlyRate] = useState(settings.defaultHourlyRate); const [dayPricingEnabled, setDayPricingEnabled] = useState(settings.dayPricingEnabled); const [nightPricingEnabled, setNightPricingEnabled] = useState(settings.nightPricingEnabled); const [nightHourlyRate, setNightHourlyRate] = useState(Number(settings.pricingProfile.night_hourly_rate)); const [weekendHourlyRate, setWeekendHourlyRate] = useState(Number(settings.pricingProfile.weekend_hourly_rate)); const [nightStartsAt, setNightStartsAt] = useState(settings.pricingProfile.night_starts_at); const [nightEndsAt, setNightEndsAt] = useState(settings.pricingProfile.night_ends_at);
  return <div><div className="mb-6"><h2 className="font-display text-4xl uppercase">Pricing Settings</h2><p className="text-sm text-steel">Global currency, default hourly rate, and time windows.</p></div><form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={(e) => { e.preventDefault(); onSubmit({ currencyCode, defaultHourlyRate, dayPricingEnabled, nightPricingEnabled, nightHourlyRate, weekendHourlyRate, nightStartsAt, nightEndsAt }); }}><Field label="Currency"><select className="input" value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}><option value="MAD">MAD</option><option value="USD">USD</option></select></Field><Field label="Default hourly rate"><input className="input" type="number" step="0.01" value={defaultHourlyRate} onChange={(e) => setDefaultHourlyRate(Number(e.target.value))} /></Field><Field label="Night hourly rate"><input className="input" type="number" step="0.01" value={nightHourlyRate} onChange={(e) => setNightHourlyRate(Number(e.target.value))} /></Field><Field label="Weekend hourly rate"><input className="input" type="number" step="0.01" value={weekendHourlyRate} onChange={(e) => setWeekendHourlyRate(Number(e.target.value))} /></Field><Field label="Night starts"><input className="input" value={nightStartsAt} onChange={(e) => setNightStartsAt(e.target.value)} /></Field><Field label="Night ends"><input className="input" value={nightEndsAt} onChange={(e) => setNightEndsAt(e.target.value)} /></Field><label className="flex items-center gap-3 text-sm text-steel"><input type="checkbox" checked={dayPricingEnabled} onChange={(e) => setDayPricingEnabled(e.target.checked)} />Day pricing enabled</label><label className="flex items-center gap-3 text-sm text-steel"><input type="checkbox" checked={nightPricingEnabled} onChange={(e) => setNightPricingEnabled(e.target.checked)} />Night pricing enabled</label><button className="rounded-2xl bg-aqua px-4 py-3 font-bold text-black">Save settings</button></form></div>;
}

function ConfirmModal({ title, onClose, onConfirm }: { title: string; onClose: () => void; onConfirm: () => void }) { return <Modal title={title} onClose={onClose}><p className="text-sm text-steel">This action cannot be undone. Linked records may block deletion.</p><div className="mt-6 flex gap-3"><button className="rounded-2xl border border-white/10 px-4 py-3" onClick={onClose}>Cancel</button><button className="rounded-2xl bg-red-300 px-4 py-3 font-bold text-black" onClick={onConfirm}>Delete</button></div></Modal>; }
