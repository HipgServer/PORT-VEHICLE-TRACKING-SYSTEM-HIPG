"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { PortMap } from "@/components/map/PortMap";
import { InterruptedDutyRecoveryModal } from "@/components/fleet/InterruptedDutyRecoveryModal";
import { usePortSocket } from "@/lib/socket/client";
import {
  Truck,
  Layers,
  Radio,
  RefreshCw,
  Clock,
  ShieldAlert,
  MapPin,
  Search,
  ChevronRight,
  Route,
  Maximize2,
  Minimize2,
  Gauge,
  Navigation,
  ArrowRight,
  Compass,
  AlertTriangle,
} from "lucide-react";

function formatRelativeTime(seconds?: number | null): string {
  if (seconds == null) return "—";
  if (seconds < 10) return "Just now";
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export default function DashboardPage() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [yards, setYards] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [recoverySession, setRecoverySession] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  // Map UI Controls
  const [is3D, setIs3D] = useState(false);
  const [mapStyle, setMapStyle] = useState<"satellite" | "street">("satellite");
  const [showRoutes, setShowRoutes] = useState(true);
  const [showYards, setShowYards] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [routeTrail, setRouteTrail] = useState<[number, number][]>([]);

  // Fleet Table Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { socket, isConnected } = usePortSocket();

  const fetchDashboardData = useCallback(async () => {
    try {
      const [vRes, yRes, eRes] = await Promise.all([
        fetch("/api/vehicles"),
        fetch("/api/yards"),
        fetch("/api/events?limit=10"),
      ]);

      if (vRes.ok) {
        const vData = await vRes.json();
        if (vData?.vehicles) {
          setVehicles(vData.vehicles);
          setSelectedVehicleId((prev) => {
            if (prev && vData.vehicles.some((v: any) => v.id === prev)) return prev;
            const online = vData.vehicles.find((v: any) => v.trackingStatus === "ONLINE");
            return online?.id || vData.vehicles[0]?.id || null;
          });
        }
      }

      if (yRes.ok) {
        const yData = await yRes.json();
        if (yData?.yards) setYards(yData.yards);
      }

      if (eRes.ok) {
        const eData = await eRes.json();
        if (eData?.events) setEvents(eData.events);
      }
    } catch {
      // Gracefully handle transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    const pollInterval = isConnected ? 8000 : 2000;
    const interval = setInterval(fetchDashboardData, pollInterval);
    return () => clearInterval(interval);
  }, [fetchDashboardData, isConnected]);

  // Fetch route trail for selected vehicle when showRoutes is enabled
  useEffect(() => {
    if (!showRoutes || !selectedVehicleId) {
      setRouteTrail([]);
      return;
    }

    let cancelled = false;
    fetch(`/api/history?vehicleId=${selectedVehicleId}&limit=100`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.points) {
          setRouteTrail(data.points.map((p: any) => p.coordinates as [number, number]));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [selectedVehicleId, showRoutes]);

  // Real-time Socket.IO Event Listeners
  useEffect(() => {
    if (!socket) return;

    const handleLocation = (data: any) => {
      setVehicles((prev) => {
        const exists = prev.some((v) => v.id === data.vehicleId);
        if (!exists) {
          fetchDashboardData();
          return prev;
        }
        return prev.map((v) => {
          if (v.id === data.vehicleId) {
            return {
              ...v,
              longitude: data.coordinates[0],
              latitude: data.coordinates[1],
              location: { type: "Point", coordinates: data.coordinates },
              speed: data.speed,
              heading: data.heading,
              accuracy: data.accuracy,
              isMoving: (data.speed || 0) > 1.5,
              trackingStatus: data.trackingStatus,
              dutyStatus: data.dutyStatus,
              lastAcceptedGpsTime: data.timestamp,
              secondsSinceLastUpdate: 0,
              isLive: true,
              assignedDriverName: data.driverName || v.assignedDriverName,
              currentYard: data.currentYardId
                ? { _id: data.currentYardId, name: data.currentYardName }
                : v.currentYard,
            };
          }
          return v;
        });
      });

      // Append live point to route trail if this vehicle is selected
      if (showRoutes && data.vehicleId === selectedVehicleId && data.coordinates) {
        setRouteTrail((prev) => [...prev.slice(-149), data.coordinates]);
      }
    };

    const handleStatus = (data: any) => {
      setVehicles((prev) =>
        prev.map((v) =>
          v.id === data.vehicleId
            ? { ...v, trackingStatus: data.trackingStatus, dutyStatus: data.dutyStatus }
            : v
        )
      );
    };

    const handleInterrupted = (data: any) => {
      setVehicles((prev) =>
        prev.map((v) =>
          v.id === data.vehicleId
            ? { ...v, trackingStatus: "TRACKING_INTERRUPTED", dutyStatus: "DUTY_INTERRUPTED" }
            : v
        )
      );
    };

    const handleYardEvent = (data: any, eventType: string) => {
      setEvents((prev) => [
        {
          _id: `live-${Date.now()}`,
          eventType,
          timestamp: data.timestamp || new Date().toISOString(),
          vehicleId: { vehicleNumber: data.vehicleNumber || "Vehicle" },
          yardId: { name: data.yardName },
        },
        ...prev.slice(0, 9),
      ]);
    };

    socket.on("vehicle:location", handleLocation);
    socket.on("vehicle:status", handleStatus);
    socket.on("vehicle:tracking-interrupted", handleInterrupted);
    socket.on("vehicle:yard-entered", (d) => handleYardEvent(d, "YARD_ENTERED"));
    socket.on("vehicle:yard-exited", (d) => handleYardEvent(d, "YARD_EXITED"));

    return () => {
      socket.off("vehicle:location", handleLocation);
      socket.off("vehicle:status", handleStatus);
      socket.off("vehicle:tracking-interrupted", handleInterrupted);
      socket.off("vehicle:yard-entered");
      socket.off("vehicle:yard-exited");
    };
  }, [socket, selectedVehicleId, showRoutes, fetchDashboardData]);

  // KPI Metrics
  const totalVehicles = vehicles.length;
  const onlineCount = vehicles.filter((v) => v.trackingStatus === "ONLINE").length;
  const movingCount = vehicles.filter(
    (v) => v.trackingStatus === "ONLINE" && ((v.speed || 0) > 1.5 || v.isMoving)
  ).length;
  const onDutyCount = vehicles.filter((v) => v.dutyStatus === "DUTY_ACTIVE").length;
  const interruptedCount = vehicles.filter(
    (v) => v.trackingStatus === "TRACKING_INTERRUPTED" || v.dutyStatus === "DUTY_INTERRUPTED"
  ).length;

  // Filtered Fleet List
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        v.vehicleNumber?.toLowerCase().includes(q) ||
        v.assignedDriverName?.toLowerCase().includes(q) ||
        v.currentYard?.name?.toLowerCase().includes(q);

      const isMoving = v.trackingStatus === "ONLINE" && ((v.speed || 0) > 1.5 || v.isMoving);
      let matchesStatus = true;
      if (statusFilter === "online") matchesStatus = v.trackingStatus === "ONLINE";
      else if (statusFilter === "moving") matchesStatus = isMoving;
      else if (statusFilter === "stopped") matchesStatus = v.trackingStatus === "ONLINE" && !isMoving;
      else if (statusFilter === "interrupted")
        matchesStatus = v.trackingStatus === "TRACKING_INTERRUPTED";
      else if (statusFilter === "offline")
        matchesStatus = v.trackingStatus === "OFFLINE" || v.trackingStatus === "NOT_ON_DUTY";

      return matchesSearch && matchesStatus;
    });
  }, [vehicles, searchQuery, statusFilter]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) || vehicles[0] || null,
    [vehicles, selectedVehicleId]
  );

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto w-full">
      {/* Top 4 KPI Cards (matching mockup) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Ferry Units */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Total Ferry Units</span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{totalVehicles}</span>
                <span className="text-[11px] font-bold text-blue-600">Fleet</span>
              </div>
            </div>
          </div>
          <svg className="w-16 h-8 text-blue-500/40" viewBox="0 0 64 32" fill="none">
            <path d="M2 26 Q16 20 26 22 T48 10 T62 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* Card 2: Active GPS Vehicles */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
              <Radio className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Active Vehicles</span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{onlineCount}</span>
                <span className="text-[11px] font-bold text-emerald-600">{movingCount} moving</span>
              </div>
            </div>
          </div>
          <svg className="w-16 h-8 text-emerald-500/40" viewBox="0 0 64 32" fill="none">
            <path d="M2 28 Q18 24 30 18 T50 12 T62 4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* Card 3: In Transit / On Duty */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-500 block">On Duty Shifts</span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className="text-2xl font-black text-slate-900">{onDutyCount}</span>
                <span className="text-[11px] font-bold text-amber-600">Active</span>
              </div>
            </div>
          </div>
          <svg className="w-16 h-8 text-amber-500/40" viewBox="0 0 64 32" fill="none">
            <path d="M2 24 Q14 26 28 16 T46 18 T62 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* Card 4: Interrupted Alerts */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Interrupted Alerts</span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span
                  className={`text-2xl font-black ${
                    interruptedCount > 0 ? "text-rose-600" : "text-slate-900"
                  }`}
                >
                  {interruptedCount}
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  {interruptedCount > 0 ? "Needs attention" : "All clear"}
                </span>
              </div>
            </div>
          </div>
          <svg className="w-16 h-8 text-purple-500/40" viewBox="0 0 64 32" fill="none">
            <path d="M2 18 Q18 14 32 20 T50 14 T62 22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      {/* Main Middle Row: Port Yard Map (8 cols) + Ferry Fleet Table (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Interactive Port Yard Map */}
        <div
          className={`${
            isFullscreen ? "fixed inset-4 z-50" : "xl:col-span-8"
          } bg-white border border-slate-200/80 rounded-2xl shadow-sm flex flex-col overflow-hidden`}
        >
          {/* Map Toolbar */}
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <MapPin className="w-4 h-4 text-blue-600" />
              <h2 className="font-bold text-sm text-slate-900">Port Yard Map</h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* 2D / 3D Toggle */}
              <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setIs3D(false)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    !is3D ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  2D
                </button>
                <button
                  type="button"
                  onClick={() => setIs3D(true)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    is3D ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  3D
                </button>
              </div>

              {/* Layers Toggle (Satellite / Street) */}
              <button
                type="button"
                onClick={() => setMapStyle((s) => (s === "satellite" ? "street" : "satellite"))}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 transition ${
                  mapStyle === "satellite"
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{mapStyle === "satellite" ? "Satellite" : "Street"}</span>
              </button>

              {/* Routes Toggle */}
              <button
                type="button"
                onClick={() => setShowRoutes((r) => !r)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 transition ${
                  showRoutes
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Route className="w-3.5 h-3.5" />
                <span>Routes</span>
              </button>

              {/* Yards Toggle */}
              <button
                type="button"
                onClick={() => setShowYards((y) => !y)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 transition ${
                  showYards
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Yards</span>
              </button>

              {/* Refresh */}
              <button
                type="button"
                onClick={fetchDashboardData}
                className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                title="Refresh Map Data"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              {/* Fullscreen */}
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Map Canvas */}
          <div className={`p-3 flex-1 ${isFullscreen ? "h-full" : "h-[430px]"}`}>
            <PortMap
              yards={yards}
              vehicles={vehicles}
              selectedVehicleId={selectedVehicleId}
              onSelectVehicle={setSelectedVehicleId}
              showBreadcrumbTrail={showRoutes ? routeTrail : undefined}
              showYards={showYards}
              is3D={is3D}
              mapStyle={mapStyle}
            />
          </div>
        </div>

        {/* Right Panel: Ferry Fleet List */}
        <div className="xl:col-span-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm flex flex-col overflow-hidden h-[500px] xl:h-auto">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Truck className="w-4 h-4 text-blue-600" />
              <h2 className="font-bold text-sm text-slate-900">Ferry Fleet</h2>
            </div>
            <Link
              href="/history"
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center space-x-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Search & Status Filter */}
          <div className="p-3 border-b border-slate-100 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by Ferry No..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="all">All Status</option>
              <option value="online">Online</option>
              <option value="moving">Moving</option>
              <option value="stopped">Stopped</option>
              <option value="interrupted">Interrupted</option>
              <option value="offline">Offline</option>
            </select>
          </div>

          {/* Fleet Table Header */}
          <div className="grid grid-cols-12 px-4 py-2 bg-slate-50/80 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <div className="col-span-4">Vehicle</div>
            <div className="col-span-3">Status</div>
            <div className="col-span-2">Speed</div>
            <div className="col-span-3 text-right">Last Update</div>
          </div>

          {/* Fleet Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading && vehicles.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading fleet...</div>
            ) : filteredVehicles.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <Truck className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="font-semibold text-slate-700">No Ferry Vehicles Found</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Start tracking from Driver Mode to see live vehicles here.
                </p>
              </div>
            ) : (
              filteredVehicles.map((v) => {
                const isSelected = selectedVehicle?.id === v.id;
                const isMoving = v.trackingStatus === "ONLINE" && ((v.speed || 0) > 1.5 || v.isMoving);
                const isInterrupted =
                  v.trackingStatus === "TRACKING_INTERRUPTED" || v.dutyStatus === "DUTY_INTERRUPTED";

                let badgeClass = "bg-slate-100 text-slate-600";
                let badgeLabel =
                  v.trackingStatus === "OFFLINE"
                    ? "Offline"
                    : v.dutyStatus === "NOT_ON_DUTY"
                    ? "Off Duty"
                    : "Idle";
                let iconBg = "bg-slate-100 text-slate-600";

                if (v.trackingStatus === "ONLINE") {
                  if (isMoving) {
                    badgeClass = "bg-emerald-100 text-emerald-700";
                    badgeLabel = "Moving";
                    iconBg = "bg-emerald-100 text-emerald-600";
                  } else {
                    badgeClass = "bg-blue-100 text-blue-700";
                    badgeLabel = "Stopped";
                    iconBg = "bg-blue-100 text-blue-600";
                  }
                } else if (isInterrupted) {
                  badgeClass = "bg-rose-100 text-rose-700";
                  badgeLabel = "Interrupted";
                  iconBg = "bg-rose-100 text-rose-600";
                } else if (v.trackingStatus === "STALE") {
                  badgeClass = "bg-amber-100 text-amber-700";
                  badgeLabel = "Stale";
                  iconBg = "bg-amber-100 text-amber-600";
                }

                return (
                  <div
                    key={v.id}
                    onClick={() => setSelectedVehicleId(v.id)}
                    className={`grid grid-cols-12 items-center px-4 py-3 cursor-pointer transition ${
                      isSelected
                        ? "bg-blue-50/80 border-l-4 border-blue-600"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="col-span-4 flex items-center space-x-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}
                      >
                        <Truck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900 truncate">
                          {v.vehicleNumber}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {v.assignedDriverName || v.makeModel}
                        </div>
                      </div>
                    </div>

                    <div className="col-span-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}`}
                      >
                        {badgeLabel}
                      </span>
                    </div>

                    <div className="col-span-2 text-xs font-semibold text-slate-700">
                      {Math.round(v.speed || 0)} km/h
                    </div>

                    <div className="col-span-3 flex items-center justify-end space-x-1 text-[11px] text-slate-500">
                      <span>{formatRelativeTime(v.secondsSinceLastUpdate)}</span>
                      {isInterrupted && v.activeDutySessionId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRecoverySession({
                              _id: v.activeDutySessionId,
                              vehicleNumber: v.vehicleNumber,
                              driverName: v.assignedDriverName,
                            });
                          }}
                          className="p-1 rounded bg-rose-100 text-rose-700 hover:bg-rose-200"
                          title="Recover Interrupted Session"
                        >
                          <AlertTriangle className="w-3 h-3" />
                        </button>
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Selected Vehicle Details, Route Progress, Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Selected Vehicle Details */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm mb-3">
            <Truck className="w-4 h-4 text-blue-600" />
            <span>Selected Vehicle Details</span>
          </div>

          {selectedVehicle ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                    <Truck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-base font-black text-slate-900">
                        {selectedVehicle.vehicleNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                        {selectedVehicle.trackingStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedVehicle.assignedDriverName
                        ? `Driver: ${selectedVehicle.assignedDriverName}`
                        : selectedVehicle.makeModel}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block">Speed</span>
                  <span className="font-bold text-slate-900">
                    {(selectedVehicle.speed || 0).toFixed(1)} km/h
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Accuracy</span>
                  <span className="font-bold text-slate-900">
                    {selectedVehicle.accuracy ? `${selectedVehicle.accuracy.toFixed(0)} m` : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Yard</span>
                  <span className="font-bold text-slate-900 truncate block">
                    {selectedVehicle.currentYard?.name || "Terminal"}
                  </span>
                </div>
              </div>

              <Link
                href={`/history?vehicleId=${selectedVehicle.id}`}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition shadow-sm"
              >
                <span>View Details & History</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">
              Select a vehicle from the fleet list or map.
            </div>
          )}
        </div>

        {/* 2. Route & Telemetry Progress */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm mb-3">
            <Navigation className="w-4 h-4 text-blue-600" />
            <span>Live Telemetry & Position</span>
          </div>

          {selectedVehicle ? (
            <div className="space-y-4">
              {/* Visual Progress Bar */}
              <div className="flex items-center justify-between px-2 pt-2">
                <div className="text-center">
                  <div className="w-8 h-8 mx-auto rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-1">
                    <Compass className="w-4 h-4" />
                  </div>
                  <span className="text-[11px] font-bold text-slate-700">Port Gate</span>
                </div>

                <div className="flex-1 mx-3 relative flex items-center">
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-blue-600 rounded-full transition-all duration-500"
                      style={{
                        width: selectedVehicle.trackingStatus === "ONLINE" ? "62%" : "20%",
                      }}
                    />
                  </div>
                  <div
                    className="absolute -translate-x-1/2 w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-md border-2 border-white transition-all duration-500"
                    style={{
                      left: selectedVehicle.trackingStatus === "ONLINE" ? "62%" : "20%",
                    }}
                  >
                    <Truck className="w-3.5 h-3.5" />
                  </div>
                </div>

                <div className="text-center">
                  <div className="w-8 h-8 mx-auto rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-1">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <span className="text-[11px] font-bold text-slate-700">
                    {selectedVehicle.currentYard?.code || "Yard"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <span className="text-[10px] text-slate-400 block">Coordinates</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {selectedVehicle.latitude && selectedVehicle.longitude
                      ? `${selectedVehicle.latitude.toFixed(5)}, ${selectedVehicle.longitude.toFixed(5)}`
                      : "Waiting for GPS"}
                  </span>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <span className="text-[10px] text-slate-400 block">Heading & Sync</span>
                  <span className="font-semibold text-slate-800">
                    {selectedVehicle.heading ?? 0}° • {formatRelativeTime(selectedVehicle.secondsSinceLastUpdate)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">No telemetry available.</div>
          )}
        </div>

        {/* 3. Recent Activity */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2 text-slate-800 font-bold text-sm">
              <Gauge className="w-4 h-4 text-blue-600" />
              <span>Recent Activity</span>
            </div>
            <Link
              href="/audit"
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center space-x-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-40 pr-1">
            {events.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No recent yard or tracking events yet.
              </div>
            ) : (
              events.slice(0, 5).map((ev, idx) => {
                const time = ev.timestamp
                  ? new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    })
                  : "--:--";
                const vNum = ev.vehicleId?.vehicleNumber || "Vehicle";
                const yardName = ev.yardId?.name || "Port Yard";
                const dotColor =
                  ev.eventType === "YARD_ENTERED"
                    ? "bg-emerald-500"
                    : ev.eventType === "YARD_EXITED"
                    ? "bg-amber-500"
                    : "bg-blue-500";

                return (
                  <div key={ev._id || idx} className="flex items-center space-x-3 text-xs">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">{time}</span>
                    <span className="text-slate-700 truncate">
                      <strong className="text-slate-900">{vNum}</strong>{" "}
                      {ev.eventType === "YARD_ENTERED"
                        ? `entered ${yardName}`
                        : ev.eventType === "YARD_EXITED"
                        ? `exited ${yardName}`
                        : `updated at ${yardName}`}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Supervisor Recovery Modal */}
      {recoverySession && (
        <InterruptedDutyRecoveryModal
          session={recoverySession}
          onClose={() => setRecoverySession(null)}
          onRecovered={fetchDashboardData}
        />
      )}
    </div>
  );
}
