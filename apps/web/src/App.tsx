import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AnalyticsSummary } from "@gaming-club/shared";
import { apiFetch } from "./api";
import { connectRealtime } from "./socket";
import { useAppStore } from "./store";

type LoginResponse = {
  token: string;
  user: {
    id: string;
    username: string;
    fullName: string;
    role: "admin" | "staff";
  };
};

type Device = {
  id: string;
  name: string;
  type: "PS5" | "PS4" | "PC";
  station_number: number;
  status: "available" | "in_use" | "reserved";
  current_session_id: string | null;
};

type LiveSession = {
  id: string;
  device_id: string;
  player_name: string;
  status: "active" | "paused";
  started_at: string;
  total_charge: number;
};

type ClosedSession = {
  id: string;
  player_name: string;
  total_charge: string;
  ended_at: string;
};

type Product = {
  id: string;
  name: string;
  category: string;
  unit_price: string;
  stock_quantity: number;
};

const queryKeys = {
  devices: ["devices"],
  liveSessions: ["liveSessions"],
  closedSessions: ["closedSessions"],
  products: ["products"],
  summary: ["summary"],
  logs: ["logs"]
};

export function App() {
  const { user, setUser } = useAppStore();
  const queryClient = useQueryClient();

  useEffect(() => {
    const raw = localStorage.getItem("gc_user");
    if (raw) {
      setUser(JSON.parse(raw));
    }
  }, [setUser]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const socket = connectRealtime(() => {
      queryClient.invalidateQueries();
    });

    return () => socket.close();
  }, [queryClient, user]);

  const devices = useQuery({
    queryKey: queryKeys.devices,
    queryFn: () => apiFetch("/devices") as Promise<Device[]>,
    enabled: Boolean(user),
    refetchInterval: 15000
  });

  const liveSessions = useQuery({
    queryKey: queryKeys.liveSessions,
    queryFn: () => apiFetch("/sessions/active") as Promise<LiveSession[]>,
    enabled: Boolean(user),
    refetchInterval: 5000
  });

  const closedSessions = useQuery({
    queryKey: queryKeys.closedSessions,
    queryFn: () => apiFetch("/sessions/recent-completed") as Promise<ClosedSession[]>,
    enabled: Boolean(user),
    refetchInterval: 10000
  });

  const products = useQuery({
    queryKey: queryKeys.products,
    queryFn: () => apiFetch("/pos/products") as Promise<Product[]>,
    enabled: Boolean(user)
  });

  const summary = useQuery({
    queryKey: queryKeys.summary,
    queryFn: () => apiFetch("/analytics/summary") as Promise<AnalyticsSummary>,
    enabled: Boolean(user),
    refetchInterval: 15000
  });

  const logs = useQuery({
    queryKey: queryKeys.logs,
    queryFn: () => apiFetch("/analytics/logs") as Promise<Array<{ id: string; action: string; full_name: string; created_at: string }>>,
    enabled: user?.role === "admin"
  });

  const sessionByDevice = useMemo(() => {
    const map = new Map<string, LiveSession>();
    for (const session of liveSessions.data ?? []) {
      map.set(session.device_id, session);
    }
    return map;
  }, [liveSessions.data]);

  if (!user) {
    return <LoginScreen onLoggedIn={setUser} />;
  }

  return (
    <main className="min-h-screen px-4 py-4 md:px-8 md:py-8">
      <div className="mx-auto max-w-[1600px]">
        <header className="mb-6 flex flex-col gap-4 rounded-[32px] border border-white/10 bg-white/5 px-6 py-5 backdrop-blur md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-display text-sm uppercase tracking-[0.4em] text-aqua">Arena Control</p>
            <h1 className="font-display text-5xl uppercase leading-none text-ink md:text-7xl">Gaming Club Console</h1>
            <p className="mt-2 max-w-2xl text-sm text-steel">
              Live session timers, floor operations, product sales, and revenue visibility in one operator dashboard.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-full border border-white/10 bg-black/20 px-4 py-2 text-sm">
              {user.fullName} � {user.role}
            </div>
            <button
              className="rounded-full bg-ember px-4 py-2 text-sm font-bold text-black"
              onClick={() => {
                localStorage.removeItem("gc_token");
                localStorage.removeItem("gc_user");
                setUser(null);
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        <section className="mb-6 grid gap-4 md:grid-cols-5">
          <MetricCard label="Revenue Today" value={`$${summary.data?.revenueToday ?? 0}`} accent="text-ember" />
          <MetricCard label="Active Sessions" value={`${summary.data?.activeSessions ?? 0}`} accent="text-aqua" />
          <MetricCard label="Available Devices" value={`${summary.data?.availableDevices ?? 0}`} accent="text-lime" />
          <MetricCard label="Low Stock" value={`${summary.data?.lowStockCount ?? 0}`} accent="text-amber-200" />
          <MetricCard label="Peak Hour" value={summary.data?.peakHourLabel ?? "--"} accent="text-white" />
        </section>

        <div className="grid-shell">
          <section className="space-y-6">
            <div className="panel p-6">
              <div className="mb-5">
                <h2 className="font-display text-3xl uppercase tracking-wide">Device Floor</h2>
                <p className="text-sm text-steel">Start, pause, resume, or stop sessions without leaving the board.</p>
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {(devices.data ?? []).map((device) => (
                  <DeviceCard
                    key={device.id}
                    device={device}
                    session={sessionByDevice.get(device.id)}
                    onRefresh={() => queryClient.invalidateQueries()}
                  />
                ))}
              </div>
            </div>

            {user.role === "admin" && (
              <div className="panel p-6">
                <h2 className="font-display text-3xl uppercase tracking-wide">Staff Activity</h2>
                <div className="mt-4 space-y-3">
                  {(logs.data ?? []).map((log) => (
                    <div key={log.id} className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                      <div>
                        <div className="font-semibold">{log.action}</div>
                        <div className="text-sm text-steel">{log.full_name ?? "System"}</div>
                      </div>
                      <div className="text-sm text-steel">{new Date(log.created_at).toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="space-y-6">
            <POSPanel products={products.data ?? []} closedSessions={closedSessions.data ?? []} onRefresh={() => queryClient.invalidateQueries()} />
            <div className="panel p-6">
              <h2 className="font-display text-3xl uppercase tracking-wide">Operations Notes</h2>
              <ul className="mt-4 space-y-3 text-sm text-steel">
                <li>Night rate and weekend rate are resolved automatically when a session starts.</li>
                <li>Only one active or paused session can exist per device.</li>
                <li>Completed sessions remain visible at the POS until they are checked out.</li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: (user: LoginResponse["user"]) => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="panel w-full max-w-md p-8">
        <p className="font-display text-sm uppercase tracking-[0.4em] text-aqua">Club Access</p>
        <h1 className="mt-2 font-display text-5xl uppercase">Operator Login</h1>
        <p className="mt-2 text-sm text-steel">Use the seeded admin/admin123 or staff/staff123 credentials.</p>
        <form
          className="mt-8 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            try {
              const response = await apiFetch("/auth/login", {
                method: "POST",
                body: JSON.stringify({ username, password })
              }) as LoginResponse;
              localStorage.setItem("gc_token", response.token);
              localStorage.setItem("gc_user", JSON.stringify(response.user));
              onLoggedIn(response.user);
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "Login failed");
            }
          }}
        >
          <label className="block text-sm">
            <span className="mb-2 block text-steel">Username</span>
            <input className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 outline-none" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-2 block text-steel">Password</span>
            <input className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 outline-none" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error ? <p className="text-sm text-red-300">{error}</p> : null}
          <button className="w-full rounded-2xl bg-ember px-4 py-3 font-bold text-black">Enter dashboard</button>
        </form>
      </div>
    </main>
  );
}

function MetricCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="metric-card">
      <div className="text-xs uppercase tracking-[0.3em] text-steel">{label}</div>
      <div className={`mt-3 font-display text-4xl uppercase ${accent}`}>{value}</div>
    </div>
  );
}

function DeviceCard({
  device,
  session,
  onRefresh
}: {
  device: Device;
  session?: LiveSession;
  onRefresh: () => void;
}) {
  const [playerName, setPlayerName] = useState("");

  const statusColor = {
    available: "bg-lime/15 text-lime",
    in_use: "bg-ember/15 text-ember",
    reserved: "bg-aqua/15 text-aqua"
  }[device.status];

  const sessionAction = async (path: string) => {
    await apiFetch(path, { method: "POST" });
    onRefresh();
  };

  return (
    <div className="rounded-[28px] border border-white/10 bg-black/20 p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-display text-3xl uppercase leading-none">{device.name}</div>
          <div className="mt-1 text-sm text-steel">
            {device.type} � Station {device.station_number}
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] ${statusColor}`}>
          {device.status.replace("_", " ")}
        </span>
      </div>

      {session ? (
        <div className="mt-5 space-y-3">
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
            <div className="text-sm text-steel">{session.player_name}</div>
            <div className="font-display text-3xl uppercase">${session.total_charge.toFixed(2)}</div>
            <div className="text-xs uppercase tracking-[0.2em] text-steel">{session.status}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {session.status === "active" ? (
              <button type="button" className="rounded-2xl border border-white/10 px-4 py-3 text-sm" onClick={() => sessionAction(`/sessions/${session.id}/pause`)}>
                Pause
              </button>
            ) : (
              <button type="button" className="rounded-2xl border border-white/10 px-4 py-3 text-sm" onClick={() => sessionAction(`/sessions/${session.id}/resume`)}>
                Resume
              </button>
            )}
            <button type="button" className="rounded-2xl bg-ember px-4 py-3 text-sm font-bold text-black" onClick={() => sessionAction(`/sessions/${session.id}/stop`)}>
              Stop
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-5 space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!playerName.trim()) {
              return;
            }
            await apiFetch("/sessions/start", {
              method: "POST",
              body: JSON.stringify({ deviceId: device.id, playerName })
            });
            setPlayerName("");
            onRefresh();
          }}
        >
          <input
            className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 outline-none"
            placeholder="Player name"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
          />
          <button className="w-full rounded-2xl bg-lime px-4 py-3 text-sm font-bold text-black">Start session</button>
        </form>
      )}
    </div>
  );
}

function POSPanel({
  products,
  closedSessions,
  onRefresh
}: {
  products: Product[];
  closedSessions: ClosedSession[];
  onRefresh: () => void;
}) {
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "wallet">("cash");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const selectedSession = closedSessions.find((session) => session.id === selectedSessionId);
  const sessionTotal = selectedSession ? Number(selectedSession.total_charge) : 0;
  const productTotal = products.reduce((sum, product) => sum + (cart[product.id] ?? 0) * Number(product.unit_price), 0);
  const total = sessionTotal + productTotal;

  return (
    <div className="panel p-6">
      <h2 className="font-display text-3xl uppercase tracking-wide">POS Desk</h2>
      <div className="mt-5 rounded-[24px] border border-white/10 bg-black/20 p-4">
        <label className="mb-4 block text-sm">
          <span className="mb-2 block text-steel">Attach completed session</span>
          <select className="w-full rounded-2xl border border-white/10 bg-panel px-4 py-3" value={selectedSessionId} onChange={(e) => setSelectedSessionId(e.target.value)}>
            <option value="">No session</option>
            {closedSessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.player_name} � ${Number(session.total_charge).toFixed(2)}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-3">
          {products.map((product) => (
            <div key={product.id} className="flex items-center justify-between rounded-2xl border border-white/10 px-4 py-3">
              <div>
                <div className="font-semibold">{product.name}</div>
                <div className="text-sm text-steel">
                  {product.category} � ${Number(product.unit_price).toFixed(2)} � stock {product.stock_quantity}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button type="button" className="h-9 w-9 rounded-full border border-white/10" onClick={() => setCart((state) => ({ ...state, [product.id]: Math.max((state[product.id] ?? 0) - 1, 0) }))}>
                  -
                </button>
                <span className="w-4 text-center">{cart[product.id] ?? 0}</span>
                <button type="button" className="h-9 w-9 rounded-full border border-white/10" onClick={() => setCart((state) => ({ ...state, [product.id]: (state[product.id] ?? 0) + 1 }))}>
                  +
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto]">
          <select className="rounded-2xl border border-white/10 bg-panel px-4 py-3" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as "cash" | "card" | "wallet")}>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="wallet">Wallet</option>
          </select>
          <button
            className="rounded-2xl bg-aqua px-5 py-3 font-bold text-black"
            onClick={async () => {
              const items = Object.entries(cart)
                .filter(([, quantity]) => quantity > 0)
                .map(([productId, quantity]) => ({ productId, quantity }));
              await apiFetch("/pos/checkout", {
                method: "POST",
                body: JSON.stringify({
                  paymentMethod,
                  sessionId: selectedSessionId || undefined,
                  items
                })
              });
              setCart({});
              setSelectedSessionId("");
              onRefresh();
            }}
          >
            Checkout ${total.toFixed(2)}
          </button>
        </div>
      </div>
    </div>
  );
}
