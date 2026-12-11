"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Ship,
  Truck,
  ShieldCheck,
  Compass,
  LogIn,
  AlertCircle,
  User,
  ArrowRight,
  Phone,
  Hash,
  UserPlus,
  Lock,
  Sparkles,
} from "lucide-react";

const QUICK_FERRIES = ["FERRY-01", "FERRY-02", "FERRY-03", "PM-12"];

export default function LoginPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"driver" | "register" | "admin">("driver");

  // Driver Login fields (auto-loaded from localStorage for 1-tap login)
  const [driverName, setDriverName] = useState("");
  const [driverNo, setDriverNo] = useState("");
  const [ferryNo, setFerryNo] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  // Driver Register fields
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regDriverNo, setRegDriverNo] = useState("");
  const [regFerryNo, setRegFerryNo] = useState("");

  // Admin fields (autosaved default: admin / Hipg0701)
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("Hipg0701");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Load saved driver details on mount for effortless daily login
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedName =
        localStorage.getItem("ferry_saved_driver_name") ||
        localStorage.getItem("peri_saved_driver_name");
      const savedDriverNo = localStorage.getItem("ferry_saved_driver_no");
      const savedFerry =
        localStorage.getItem("ferry_saved_ferry_no") ||
        localStorage.getItem("peri_saved_perry_no");

      if (savedName) setDriverName(savedName);
      if (savedDriverNo) setDriverNo(savedDriverNo);
      if (savedFerry) setFerryNo(savedFerry);

      const savedAdminUser = localStorage.getItem("ferry_admin_user");
      const savedAdminPass = localStorage.getItem("ferry_admin_pass");
      if (savedAdminUser) setUsername(savedAdminUser);
      if (savedAdminPass) setPassword(savedAdminPass);
    }
  }, []);

  const saveDriverToLocal = (name: string, dNo: string, fNo: string) => {
    if (typeof window === "undefined") return;
    if (rememberMe) {
      localStorage.setItem("ferry_saved_driver_name", name);
      if (dNo) localStorage.setItem("ferry_saved_driver_no", dNo);
      if (fNo) localStorage.setItem("ferry_saved_ferry_no", fNo);
    }
    if (fNo) {
      sessionStorage.setItem("driver_prefill_ferry", fNo);
    }
  };

  const handleDriverLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim() || !driverNo.trim() || !ferryNo.trim()) {
      setError("Please enter your Driver Name, Driver No, and today's Ferry No.");
      return;
    }

    setLoading(true);
    setError("");

    const cleanName = driverName.trim();
    const cleanDriverNo = driverNo.trim().toUpperCase();
    const cleanFerryNo = ferryNo.trim().toUpperCase();

    try {
      saveDriverToLocal(cleanName, cleanDriverNo, cleanFerryNo);

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loginType: "driver",
          driverName: cleanName,
          driverNo: cleanDriverNo,
          ferryNo: cleanFerryNo,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Driver sign-in failed");
      }

      router.push("/driver");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDriverRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regPhone.trim() || !regDriverNo.trim()) {
      setError("Please fill in Driver Name, Phone No, and Driver No.");
      return;
    }

    setLoading(true);
    setError("");

    const cleanName = regName.trim();
    const cleanPhone = regPhone.trim();
    const cleanDriverNo = regDriverNo.trim().toUpperCase();
    const cleanFerryNo = regFerryNo.trim().toUpperCase();

    try {
      const res = await fetch("/api/auth/register-driver", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driverName: cleanName,
          phone: cleanPhone,
          driverNo: cleanDriverNo,
          ferryNo: cleanFerryNo,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Driver registration failed");
      }

      saveDriverToLocal(cleanName, cleanDriverNo, cleanFerryNo);
      router.push("/driver");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("ferry_admin_user", username.trim());
        localStorage.setItem("ferry_admin_pass", password);
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loginType: "admin",
          username: username.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Administrator sign-in failed");
      }

      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f7fb] text-slate-900">
      <div className="max-w-md w-full space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 to-sky-500 flex items-center justify-center shadow-lg shadow-blue-500/25">
            <Ship className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              FERRY TRACKER
            </h1>
            <p className="text-xs text-slate-500 font-semibold mt-0.5">
              Hambantota International Port (HIPG) • Vehicle Tracking
            </p>
          </div>
        </div>

        {/* 3-Tab Switcher: Driver Login | Register | Admin */}
        <div className="grid grid-cols-3 bg-white p-1.5 rounded-2xl border border-slate-200/90 shadow-sm gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab("driver");
              setError("");
            }}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
              activeTab === "driver"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Driver Login</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("register");
              setError("");
            }}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
              activeTab === "register"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("admin");
              setError("");
            }}
            className={`py-2.5 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
              activeTab === "admin"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin</span>
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-2xl flex items-center space-x-2 shadow-sm">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        {/* 1. DRIVER LOGIN FORM */}
        {activeTab === "driver" && (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xl shadow-slate-200/50 space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h2 className="font-extrabold text-base text-slate-900">Driver Portal Access</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Enter your details &amp; today&apos;s Ferry No to start GPS tracking.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                Quick Login
              </span>
            </div>

            <form onSubmit={handleDriverLogin} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Driver Name *
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="e.g. Kamal Perera"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Driver No *
                </label>
                <div className="relative">
                  <Hash className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={driverNo}
                    onChange={(e) => setDriverNo(e.target.value.toUpperCase())}
                    placeholder="e.g. DRV-101"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold uppercase text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Today&apos;s Ferry No *
                </label>
                <div className="relative">
                  <Truck className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={ferryNo}
                    onChange={(e) => setFerryNo(e.target.value.toUpperCase())}
                    placeholder="e.g. FERRY-01"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold uppercase text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                {/* 1-Tap Ferry Quick Select */}
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="text-[10px] font-semibold text-slate-400">Quick select:</span>
                  {QUICK_FERRIES.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFerryNo(f)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${
                        ferryNo === f
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="rememberMe"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="rememberMe" className="text-xs text-slate-600 cursor-pointer select-none">
                  Remember my details on this phone for 1-tap login
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-sm transition shadow-lg shadow-emerald-600/25 disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                <span>{loading ? "Connecting..." : "LOGIN & START TRACKING"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("register");
                  setError("");
                }}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                New Driver? Register your Driver No here →
              </button>
            </div>
          </div>
        )}

        {/* 2. DRIVER REGISTER FORM */}
        {activeTab === "register" && (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xl shadow-slate-200/50 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-extrabold text-base text-slate-900">Driver Registration</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Register once with your Driver No &amp; Phone. You can change Ferry No daily.
              </p>
            </div>

            <form onSubmit={handleDriverRegister} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Driver Name *
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Kamal Perera"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Phone No *
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="e.g. 077 123 4567"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Driver No *
                  </label>
                  <div className="relative">
                    <Hash className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={regDriverNo}
                      onChange={(e) => setRegDriverNo(e.target.value.toUpperCase())}
                      placeholder="DRV-101"
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold uppercase text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Ferry No
                  </label>
                  <div className="relative">
                    <Truck className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={regFerryNo}
                      onChange={(e) => setRegFerryNo(e.target.value.toUpperCase())}
                      placeholder="FERRY-01"
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold uppercase text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-xl text-sm transition shadow-lg shadow-blue-600/25 disabled:opacity-50 flex items-center justify-center space-x-2 mt-1"
              >
                <UserPlus className="w-4 h-4" />
                <span>{loading ? "Registering..." : "REGISTER & CONTINUE"}</span>
              </button>
            </form>
          </div>
        )}

        {/* 3. ADMINISTRATOR LOGIN FORM */}
        {activeTab === "admin" && (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xl shadow-slate-200/50 space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h2 className="font-extrabold text-base text-slate-900">Port Operations Admin</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sign in to access the Live Fleet Map &amp; Yard Dashboard.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200 flex items-center space-x-1">
                <Sparkles className="w-3 h-3" />
                <span>Saved</span>
              </span>
            </div>

            <form onSubmit={handleAdminLogin} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Username
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold rounded-xl text-sm transition shadow-lg shadow-slate-900/20 disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? "Signing In..." : "SIGN IN TO DASHBOARD"}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
