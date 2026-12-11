"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Map,
  History,
  FileText,
  LogOut,
  Menu,
  X,
  Compass,
  Bell,
  Ship,
  Truck,
  ChevronDown,
} from "lucide-react";

interface NavbarProps {
  socketConnected?: boolean;
  children?: React.ReactNode;
}

export function Navbar({ socketConnected = true, children }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lastUpdateTime, setLastUpdateTime] = useState<string>("");

  const isHiddenRoute = pathname === "/login" || pathname === "/driver";

  useEffect(() => {
    if (isHiddenRoute) return;

    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});
  }, [pathname, isHiddenRoute]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setLastUpdateTime(
        now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 5000);
    return () => clearInterval(timer);
  }, []);

  if (isHiddenRoute) {
    return <main className="flex-1 flex flex-col min-h-screen bg-slate-950 text-slate-100">{children}</main>;
  }

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  const isDriver = currentUser?.role === "driver";
  const navLinks = isDriver
    ? [{ label: "Driver Tracking", href: "/driver", icon: Compass }]
    : [
        { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
        { label: "Yard Map", href: "/yards", icon: Map },
        { label: "History Trail", href: "/history", icon: History },
        { label: "Audit Logs", href: "/audit", icon: FileText },
        { label: "Driver Mode", href: "/driver", icon: Compass },
      ];

  const initials = currentUser?.fullName
    ? currentUser.fullName
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "FT";

  return (
    <div className="min-h-screen flex bg-[#f4f7fb] text-slate-900">
      {/* Desktop Left Sidebar (matching mockup) */}
      <aside className="hidden lg:flex w-60 bg-white border-r border-slate-200/90 flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div>
          {/* Brand Logo */}
          <Link href="/dashboard" className="flex items-center space-x-3 px-5 py-5 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-sky-500 flex items-center justify-center shadow-md shadow-blue-500/20">
              <Ship className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-extrabold text-sm tracking-tight text-slate-900 block leading-tight">
                Ferry Tracker
              </span>
              <span className="text-[11px] text-slate-500 font-medium block">
                Vehicle Tracking
              </span>
            </div>
          </Link>

          {/* Navigation Items */}
          <nav className="p-3 space-y-1">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-400"}`} />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom System Status Card */}
        <div className="p-4">
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-1.5">
            <div className="flex items-center space-x-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  socketConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                }`}
              />
              <span className="text-xs font-bold text-slate-800">
                {socketConnected ? "System Online" : "Reconnecting"}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span>Last Update</span>
              <span className="font-mono font-semibold text-slate-700">{lastUpdateTime || "--:--:--"}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column: Top Header + Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="h-16 bg-white/95 backdrop-blur border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center space-x-3">
            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-sm shadow-blue-600/20">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2.5">
                <h1 className="font-extrabold text-base sm:text-lg text-slate-900 tracking-tight leading-none">
                  Ferry Tracker
                </h1>
                <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium hidden sm:block mt-0.5">
                Port Container Terminal • Hambantota International Port (HIPG)
              </p>
            </div>
          </div>

          {/* Right User & Notifications */}
          <div className="flex items-center space-x-3">
            <Link
              href="/audit"
              className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
              title="Notifications & Audit Logs"
            >
              <Bell className="w-4 h-4" />
            </Link>

            {currentUser ? (
              <div className="flex items-center space-x-2.5 pl-2 border-l border-slate-200">
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <span className="text-xs font-bold text-slate-800 block leading-tight">
                    {currentUser.fullName}
                  </span>
                  <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                    {currentUser.role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1 z-20">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </div>
        )}

        <main className="flex-1 flex flex-col min-w-0">{children}</main>
      </div>
    </div>
  );
}
