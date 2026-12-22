import { gpsOfflineQueue } from "./indexedDBQueue";
import { IQueuedGpsRecord, TrackingStatus } from "@/lib/types";

export interface GpsEngineConfig {
  vehicleId: string;
  driverId: string;
  dutySessionId: string;
  deviceId?: string;
  maxAccuracyMeters?: number;
  movingIntervalMs?: number; // 5-10s
  idleIntervalMs?: number;   // 30s
  parkedIntervalMs?: number; // 60s
  onStatusChange?: (status: TrackingStatus, details?: string) => void;
  onLocationSampled?: (record: IQueuedGpsRecord) => void;
  onPendingQueueCountChange?: (count: number) => void;
}

export class GPSTrackingEngine {
  private config: Required<GpsEngineConfig>;
  private watchId: number | null = null;
  private uploadTimer: any = null;
  private isRunning: boolean = false;
  private lastSampledTime: number = 0;
  private lastUploadedTime: number = 0;
  private lastLocation: GeolocationCoordinates | null = null;
  private currentStatus: TrackingStatus = "DUTY_ENDED";
  private uploadBackoffMs: number = 1000;
  private isUploading: boolean = false;
  private suspensionTimer: any = null;
  private activePollTimer: any = null;
  private wakeLock: any = null;
  private audioCtx: AudioContext | null = null;
  private keepAliveGain: GainNode | null = null;

  constructor(config: GpsEngineConfig) {
    this.config = {
      vehicleId: config.vehicleId,
      driverId: config.driverId,
      dutySessionId: config.dutySessionId,
      deviceId: config.deviceId || "PWA-BROWSER-GPS",
      maxAccuracyMeters: config.maxAccuracyMeters ?? 2500,
      movingIntervalMs: config.movingIntervalMs ?? 2000,
      idleIntervalMs: config.idleIntervalMs ?? 5000,
      parkedIntervalMs: config.parkedIntervalMs ?? 8000,
      onStatusChange: config.onStatusChange || (() => {}),
      onLocationSampled: config.onLocationSampled || (() => {}),
      onPendingQueueCountChange: config.onPendingQueueCountChange || (() => {}),
    };

    if (typeof window !== "undefined") {
      this.attachLifecycleListeners();
    }
  }

  /**
   * Starts GPS tracking session
   */
  public async start(): Promise<boolean> {
    if (this.isRunning) return true;

    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      this.setStatus("GPS_UNAVAILABLE", "Geolocation API not available in browser");
      return false;
    }

    try {
      this.isRunning = true;
      this.setStatus("TRACKING_ACTIVE");

      // Request Screen Wake Lock & start silent audio keep-alive so mobile browsers resist suspending JS
      this.requestWakeLock();
      this.startBackgroundAudioKeepAlive();

      // Immediately acquire first fix (with low-accuracy fallback if high-accuracy times out)
      navigator.geolocation.getCurrentPosition(
        (pos) => this.handleGeolocationSuccess(pos),
        (err) => {
          if (err.code !== err.PERMISSION_DENIED) {
            navigator.geolocation.getCurrentPosition(
              (pos) => this.handleGeolocationSuccess(pos),
              () => {},
              { enableHighAccuracy: false, maximumAge: 10000, timeout: 10000 }
            );
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
      );

      // Start Geolocation watchPosition
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this.handleGeolocationSuccess(pos),
        (err) => this.handleGeolocationError(err),
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 12000,
        }
      );

      // Start separate upload worker loop
      this.startUploadLoop();

      // Active fallback poll every 3s in case browser throttles watchPosition
      this.activePollTimer = setInterval(() => {
        if (!this.isRunning) return;
        if (Date.now() - this.lastSampledTime >= 3500 && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => this.handleGeolocationSuccess(pos),
            () => {},
            { enableHighAccuracy: true, maximumAge: 1000, timeout: 4000 }
          );
        }
      }, 3000);

      return true;
    } catch (err: any) {
      this.setStatus("GPS_UNAVAILABLE", err.message);
      this.isRunning = false;
      return false;
    }
  }

  /**
   * Stops GPS tracking
   */
  public stop(): void {
    this.isRunning = false;

    if (this.watchId !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }

    if (this.uploadTimer) {
      clearTimeout(this.uploadTimer);
      this.uploadTimer = null;
    }

    if (this.activePollTimer) {
      clearInterval(this.activePollTimer);
      this.activePollTimer = null;
    }

    this.releaseWakeLock();
    this.stopBackgroundAudioKeepAlive();

    this.setStatus("DUTY_ENDED");
  }

  /**
   * Updates current configuration (e.g. dutySessionId change)
   */
  public updateConfig(newConfig: Partial<GpsEngineConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  /**
   * Primary Geolocation callback handler.
   * Separates high-frequency browser callbacks from rate-controlled sampling policy.
   */
  private async handleGeolocationSuccess(position: GeolocationPosition): Promise<void> {
    if (!this.isRunning) return;

    const coords = position.coords;
    const now = Date.now();

    // 1. Validate coordinates range
    if (
      coords.latitude < -90 ||
      coords.latitude > 90 ||
      coords.longitude < -180 ||
      coords.longitude > 180
    ) {
      return; // Reject impossible coordinate readings
    }

    // 2. Accuracy validation (allow up to configured threshold, default 200m)
    if (coords.accuracy > this.config.maxAccuracyMeters) {
      // Inaccurate reading - skip sampling
      return;
    }

    // 3. Sampling Policy Rate Throttling & Movement Detection
    const distanceMoved = this.lastLocation
      ? this.getDistanceMeters(
          this.lastLocation.latitude,
          this.lastLocation.longitude,
          coords.latitude,
          coords.longitude
        )
      : 0;

    const speedKmh = coords.speed != null && !isNaN(coords.speed) ? coords.speed * 3.6 : 0;
    const isMoving = speedKmh > 1.5 || distanceMoved >= 5;
    const hasMuchBetterAccuracy =
      this.lastLocation != null && coords.accuracy < this.lastLocation.accuracy * 0.5;
    const requiredInterval =
      this.lastSampledTime === 0 || hasMuchBetterAccuracy
        ? 0
        : isMoving
        ? this.config.movingIntervalMs
        : coords.speed === 0
        ? this.config.parkedIntervalMs
        : this.config.idleIntervalMs;

    if (now - this.lastSampledTime < requiredInterval) {
      return; // Throttled: do not sample yet
    }

    // Compute heading from movement if browser didn't provide one
    let computedHeading =
      coords.heading != null && !isNaN(coords.heading) ? Math.round(coords.heading) : 0;
    if ((coords.heading == null || isNaN(coords.heading)) && this.lastLocation && distanceMoved >= 3) {
      computedHeading = this.computeBearing(
        this.lastLocation.latitude,
        this.lastLocation.longitude,
        coords.latitude,
        coords.longitude
      );
    }

    // Compute speed from distance/time if browser speed is null
    let computedSpeedKmh = speedKmh;
    if ((coords.speed == null || isNaN(coords.speed)) && this.lastLocation && this.lastSampledTime > 0 && distanceMoved >= 3) {
      const dtHours = (now - this.lastSampledTime) / 3600000;
      if (dtHours > 0) {
        computedSpeedKmh = Math.min(80, (distanceMoved / 1000) / dtHours);
      }
    }

    this.lastSampledTime = now;
    this.lastLocation = coords;

    // 4. Create and enqueue record into IndexedDB
    const record: IQueuedGpsRecord = {
      recordId: `pwa-${now}-${Math.random().toString(36).substring(2, 8)}`,
      deviceId: this.config.deviceId,
      vehicleId: this.config.vehicleId,
      driverId: this.config.driverId,
      dutySessionId: this.config.dutySessionId,
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: Math.max(1, Math.round(coords.accuracy * 10) / 10),
      speed: Math.round(computedSpeedKmh * 10) / 10,
      heading: computedHeading,
      timestamp: new Date(position.timestamp).toISOString(),
      localCreationTimestamp: new Date().toISOString(),
      uploadStatus: "pending",
      retryCount: 0,
    };

    await gpsOfflineQueue.enqueue(record);
    this.config.onLocationSampled(record);
    this.updatePendingCount();

    // Trigger upload check
    this.triggerUploadNow();
  }

  /**
   * Geolocation error handler
   */
  private handleGeolocationError(error: GeolocationPositionError): void {
    switch (error.code) {
      case error.PERMISSION_DENIED:
        this.setStatus("GPS_PERMISSION_DENIED", "User denied GPS location access");
        break;
      case error.POSITION_UNAVAILABLE:
      case error.TIMEOUT:
        // Fallback to network/Wi-Fi geolocation if high-accuracy GPS is unavailable/timed out
        if (this.isRunning && typeof navigator !== "undefined" && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => this.handleGeolocationSuccess(pos),
            () => {
              if (error.code === error.POSITION_UNAVAILABLE) {
                this.setStatus("GPS_UNAVAILABLE", "GPS satellite signal unavailable");
              }
            },
            { enableHighAccuracy: false, maximumAge: 10000, timeout: 10000 }
          );
        }
        break;
      default:
        this.setStatus("GPS_UNAVAILABLE", error.message);
    }
  }

  /**
   * Handles document lifecycle events:
   * Keep tracking running in the background even when tab/app is minimized or switched.
   * Only stop when the driver explicitly logs out or ends duty.
   */
  private attachLifecycleListeners(): void {
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState === "visible" && this.isRunning) {
        this.requestWakeLock();
        await this.handleApplicationResumed("Browser visibility restored to active");
      }
    });

    window.addEventListener("pageshow", async () => {
      if (this.isRunning) {
        this.requestWakeLock();
        await this.handleApplicationResumed("Page reopened");
      }
    });

    window.addEventListener("offline", () => {
      this.setStatus("NETWORK_OFFLINE", "Device lost network connectivity");
    });

    window.addEventListener("online", () => {
      this.setStatus("TRACKING_ACTIVE", "Network connectivity restored");
      this.triggerUploadNow();
    });
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
        this.wakeLock = await (navigator as any).wakeLock.request("screen");
      }
    } catch {
      // Wake Lock may be unavailable on some browsers or battery saver modes
    }
  }

  private async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch {
      // Ignore release errors
    }
  }

  private startBackgroundAudioKeepAlive(): void {
    try {
      if (typeof window === "undefined") return;
      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass || this.audioCtx) return;

      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001; // Virtually silent keep-alive
      osc.frequency.value = 1;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      this.audioCtx = ctx;
      this.keepAliveGain = gain;
    } catch {
      // Ignore if AudioContext is blocked
    }
  }

  private stopBackgroundAudioKeepAlive(): void {
    try {
      if (this.keepAliveGain) {
        this.keepAliveGain.disconnect();
        this.keepAliveGain = null;
      }
      if (this.audioCtx) {
        this.audioCtx.close().catch(() => {});
        this.audioCtx = null;
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  /**
   * Called when browser is hidden, tab switched, or suspended
   */
  private handleApplicationSuspended(reason: string): void {
    if (!this.isRunning) return;

    this.setStatus("TRACKING_INTERRUPTED", reason);

    // Notify backend about tracking interruption (fire-and-forget Beacon or fetch)
    if (navigator.sendBeacon) {
      const payload = JSON.stringify({
        vehicleId: this.config.vehicleId,
        dutySessionId: this.config.dutySessionId,
        interruptedAt: new Date().toISOString(),
        reason,
      });
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon("/api/duty/interrupt", blob);
    } else {
      fetch("/api/duty/interrupt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: this.config.vehicleId,
          dutySessionId: this.config.dutySessionId,
          interruptedAt: new Date().toISOString(),
          reason,
        }),
        keepalive: true,
      }).catch(() => {});
    }
  }

  /**
   * Called when browser returns to active foreground
   */
  private async handleApplicationResumed(reason: string): Promise<void> {
    if (!this.isRunning) return;

    // Check connectivity
    if (!navigator.onLine) {
      this.setStatus("NETWORK_OFFLINE");
      return;
    }

    this.setStatus("TRACKING_ACTIVE");

    // Reinitialize watch if dropped
    if (this.watchId === null) {
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this.handleGeolocationSuccess(pos),
        (err) => this.handleGeolocationError(err),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }

    // Immediately acquire a fresh GPS sample and upload to resume ONLINE status on server
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => this.handleGeolocationSuccess(pos),
        () => {},
        { enableHighAccuracy: true, timeout: 5000 }
      );
    }

    // Flush any buffered offline records
    this.triggerUploadNow();
  }

  /**
   * Dedicated upload loop processing queued records with exponential backoff & jitter
   */
  private async processUploadQueue(): Promise<void> {
    if (this.isUploading || !navigator.onLine) return;

    this.isUploading = true;

    try {
      const pendingRecords = await gpsOfflineQueue.getPendingRecords(20);
      if (pendingRecords.length === 0) {
        this.uploadBackoffMs = 1000;
        this.isUploading = false;
        return;
      }

      await gpsOfflineQueue.markUploading(pendingRecords.map((r) => r.recordId));

      // Batch upload with keepalive so backgrounding mid-request doesn't abort it
      const response = await fetch("/api/gps/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: pendingRecords }),
        keepalive: true,
      });

      if (response.ok) {
        const result = await response.json();
        // Server accepted! Permanently remove accepted records from IndexedDB
        for (const item of pendingRecords) {
          await gpsOfflineQueue.removeConfirmed(item.recordId);
        }
        this.uploadBackoffMs = 1000; // Reset backoff on success
        this.updatePendingCount();

        // If more items remain, trigger next batch immediately
        const remainingCount = await gpsOfflineQueue.getPendingCount();
        if (remainingCount > 0) {
          setTimeout(() => this.processUploadQueue(), 100);
        }
      } else {
        // HTTP error: exponential backoff with jitter
        const jitter = Math.random() * 500;
        this.uploadBackoffMs = Math.min(this.uploadBackoffMs * 2, 30000) + jitter;
        for (const item of pendingRecords) {
          await gpsOfflineQueue.markFailed(item.recordId, `Server error ${response.status}`);
        }
      }
    } catch (err: any) {
      // Network failure: mark failed and backoff
      const jitter = Math.random() * 500;
      this.uploadBackoffMs = Math.min(this.uploadBackoffMs * 2, 30000) + jitter;
      this.setStatus("NETWORK_OFFLINE", "Network connection failed");
    } finally {
      this.isUploading = false;
      this.updatePendingCount();
    }
  }

  private startUploadLoop(): void {
    const loop = async () => {
      if (!this.isRunning) return;
      await this.processUploadQueue();
      this.uploadTimer = setTimeout(loop, Math.max(3000, this.uploadBackoffMs));
    };
    loop();
  }

  private triggerUploadNow(): void {
    if (!this.isUploading && navigator.onLine) {
      this.processUploadQueue();
    }
  }

  private async updatePendingCount(): Promise<void> {
    const count = await gpsOfflineQueue.getPendingCount();
    this.config.onPendingQueueCountChange(count);
  }

  private setStatus(status: TrackingStatus, details?: string): void {
    this.currentStatus = status;
    this.config.onStatusChange(status, details);
  }

  public getStatus(): TrackingStatus {
    return this.currentStatus;
  }

  private getDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private computeBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const toDeg = (rad: number) => (rad * 180) / Math.PI;
    const dLon = toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(toRad(lat2));
    const x =
      Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
      Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
    return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
  }
}

