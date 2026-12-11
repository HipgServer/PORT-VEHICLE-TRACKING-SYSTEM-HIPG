"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { IYardView, IVehicleView } from "@/lib/types";
import { Navigation, Gauge, Clock, MapPin, Plus, Minus, Compass, Crosshair } from "lucide-react";

interface PortMapProps {
  yards?: IYardView[];
  vehicles?: any[];
  selectedVehicleId?: string | null;
  onSelectVehicle?: (vehicleId: string) => void;
  center?: [number, number]; // [lng, lat]
  zoom?: number;
  showBreadcrumbTrail?: [number, number][]; // optional history/live path
  showYards?: boolean;
  is3D?: boolean;
  mapStyle?: "satellite" | "street";
  showLegend?: boolean;
  showFloatingPopup?: boolean;
}

const ENV_CENTER: [number, number] = [
  parseFloat(process.env.NEXT_PUBLIC_DEFAULT_LNG || "81.0940"),
  parseFloat(process.env.NEXT_PUBLIC_DEFAULT_LAT || "6.1235"),
];

export function PortMap({
  yards = [],
  vehicles = [],
  selectedVehicleId,
  onSelectVehicle,
  center = ENV_CENTER,
  zoom = 15,
  showBreadcrumbTrail,
  showYards = false,
  is3D = false,
  mapStyle = "satellite",
  showLegend = true,
  showFloatingPopup = true,
}: PortMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const [mapLoaded, setMapLoaded] = useState(false);

  // 1. Initialize MapLibre with Satellite + OSM Raster Sources
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const osmTileUrl =
      process.env.NEXT_PUBLIC_MAP_TILE_URL ||
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const satelliteTileUrl =
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          satellite: {
            type: "raster",
            tiles: [satelliteTileUrl],
            tileSize: 256,
            attribution: "Esri World Imagery",
          },
          osm: {
            type: "raster",
            tiles: [osmTileUrl],
            tileSize: 256,
            attribution: "&copy; OpenStreetMap Contributors",
          },
        },
        layers: [
          {
            id: "satellite-layer",
            type: "raster",
            source: "satellite",
            minzoom: 0,
            maxzoom: 19,
            layout: {
              visibility: mapStyle === "satellite" ? "visible" : "none",
            },
          },
          {
            id: "osm-layer",
            type: "raster",
            source: "osm",
            minzoom: 0,
            maxzoom: 19,
            layout: {
              visibility: mapStyle === "street" ? "visible" : "none",
            },
          },
        ],
      },
      center,
      zoom,
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -15 : 0,
    });

    map.on("load", () => {
      setMapLoaded(true);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch between Satellite and Street layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (map.getLayer("satellite-layer")) {
      map.setLayoutProperty(
        "satellite-layer",
        "visibility",
        mapStyle === "satellite" ? "visible" : "none"
      );
    }
    if (map.getLayer("osm-layer")) {
      map.setLayoutProperty(
        "osm-layer",
        "visibility",
        mapStyle === "street" ? "visible" : "none"
      );
    }
  }, [mapLoaded, mapStyle]);

  // Switch between 2D and 3D pitch
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    map.easeTo({
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -15 : 0,
      duration: 600,
    });
  }, [mapLoaded, is3D]);

  // 2. Render Yard GeoJSON Polygons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (!showYards || yards.length === 0) {
      if (map.getLayer("yards-labels")) map.removeLayer("yards-labels");
      if (map.getLayer("yards-outline")) map.removeLayer("yards-outline");
      if (map.getLayer("yards-fill")) map.removeLayer("yards-fill");
      if (map.getSource("yards-source")) map.removeSource("yards-source");
      return;
    }

    const geojsonData: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: yards.map((y) => ({
        type: "Feature",
        id: y.id,
        properties: {
          id: y.id,
          name: y.name,
          code: y.code,
          category: y.category,
          capacity: y.capacity,
          currentCount: y.currentCount,
          color: y.color || "#3b82f6",
        },
        geometry: y.boundary,
      })),
    };

    if (map.getSource("yards-source")) {
      (map.getSource("yards-source") as maplibregl.GeoJSONSource).setData(geojsonData);
    } else {
      map.addSource("yards-source", {
        type: "geojson",
        data: geojsonData,
      });

      map.addLayer({
        id: "yards-fill",
        type: "fill",
        source: "yards-source",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.22,
        },
      });

      map.addLayer({
        id: "yards-outline",
        type: "line",
        source: "yards-source",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.5,
        },
      });

      map.addLayer({
        id: "yards-labels",
        type: "symbol",
        source: "yards-source",
        layout: {
          "text-field": ["concat", ["get", "code"], " • ", ["get", "name"]],
          "text-size": 11,
          "text-anchor": "center",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#0f172a",
          "text-halo-color": "#ffffff",
          "text-halo-width": 2,
        },
      });
    }
  }, [mapLoaded, yards, showYards]);

  // 3. Render Live / Historical Route Trail
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (showBreadcrumbTrail && showBreadcrumbTrail.length > 1) {
      const trailData: GeoJSON.Feature = {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: showBreadcrumbTrail,
        },
      };

      if (map.getSource("trail-source")) {
        (map.getSource("trail-source") as maplibregl.GeoJSONSource).setData(trailData);
      } else {
        map.addSource("trail-source", {
          type: "geojson",
          data: trailData,
        });

        // Outer glow line
        map.addLayer({
          id: "trail-glow",
          type: "line",
          source: "trail-source",
          layout: {
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": "#60a5fa",
            "line-width": 8,
            "line-opacity": 0.35,
          },
        });

        // Core route line
        map.addLayer({
          id: "trail-layer",
          type: "line",
          source: "trail-source",
          layout: {
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": "#3b82f6",
            "line-width": 3.5,
          },
        });
      }
    } else {
      if (map.getLayer("trail-layer")) map.removeLayer("trail-layer");
      if (map.getLayer("trail-glow")) map.removeLayer("trail-glow");
      if (map.getSource("trail-source")) map.removeSource("trail-source");
    }
  }, [mapLoaded, showBreadcrumbTrail]);

  // 4. Render Vehicle Markers with Heading Rotation & Status Colors
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    const currentMarkers = markersRef.current;
    const activeVehicleIds = new Set<string>();

    vehicles.forEach((v) => {
      // Hide vehicles that are not on duty / logged out from the live map
      if (v.dutyStatus === "NOT_ON_DUTY" || v.trackingStatus === "NOT_ON_DUTY") {
        return;
      }

      const lng = v.longitude ?? v.lastLongitude;
      const lat = v.latitude ?? v.lastLatitude;
      if (lng == null || lat == null) return;
      activeVehicleIds.add(v.id);

      const isMoving = (v.speed || 0) > 1.5 || v.isMoving;
      let markerColor = "#64748b"; // Offline / Not on duty
      if (v.trackingStatus === "ONLINE") {
        markerColor = isMoving ? "#22c55e" : "#3b82f6"; // Green moving, Blue stopped
      } else if (v.trackingStatus === "STALE") {
        markerColor = "#f59e0b"; // Amber
      } else if (v.trackingStatus === "TRACKING_INTERRUPTED") {
        markerColor = "#ef4444"; // Red
      }

      const heading = v.heading ?? v.lastHeading ?? 0;
      const isSelected = selectedVehicleId === v.id;

      let marker = currentMarkers.get(v.id);

      if (!marker) {
        const el = document.createElement("div");
        el.className = "cursor-pointer transition-transform duration-300";
        el.innerHTML = `
          <div class="relative flex flex-col items-center group">
            ${
              v.trackingStatus === "ONLINE"
                ? `<span class="absolute -inset-1 rounded-full animate-ping opacity-40" style="background-color: ${markerColor}"></span>`
                : ""
            }
            <div class="marker-circle relative w-9 h-9 rounded-full border-2 border-white shadow-lg flex items-center justify-center font-bold text-[11px] text-white transition-all" style="background-color: ${markerColor}">
              <div class="marker-arrow transform transition-transform" style="transform: rotate(${heading}deg)">
                ▲
              </div>
            </div>
            <div class="marker-label relative mt-1 px-2 py-0.5 bg-slate-900/90 text-white rounded-md text-[10px] font-bold tracking-wide whitespace-nowrap shadow-md border border-white/20">
              ${v.vehicleNumber}
            </div>
          </div>
        `;

        el.addEventListener("click", (e) => {
          e.stopPropagation();
          if (onSelectVehicle) onSelectVehicle(v.id);
        });

        marker = new maplibregl.Marker({ element: el })
          .setLngLat([lng, lat])
          .addTo(map);

        currentMarkers.set(v.id, marker);
      } else {
        marker.setLngLat([lng, lat]);
        const el = marker.getElement();
        const iconDiv = el.querySelector(".marker-circle") as HTMLElement;
        const arrowDiv = el.querySelector(".marker-arrow") as HTMLElement;
        const labelDiv = el.querySelector(".marker-label") as HTMLElement;

        if (iconDiv) {
          iconDiv.style.backgroundColor = markerColor;
          iconDiv.style.boxShadow = isSelected
            ? "0 0 0 4px rgba(59,130,246,0.5), 0 8px 16px rgba(0,0,0,0.35)"
            : "0 4px 10px rgba(0,0,0,0.3)";
          iconDiv.style.transform = isSelected ? "scale(1.15)" : "scale(1)";
        }
        if (arrowDiv) {
          arrowDiv.style.transform = `rotate(${heading}deg)`;
        }
        if (labelDiv) {
          labelDiv.textContent = v.vehicleNumber;
        }
      }
    });

    for (const [id, marker] of currentMarkers.entries()) {
      if (!activeVehicleIds.has(id)) {
        marker.remove();
        currentMarkers.delete(id);
      }
    }
  }, [mapLoaded, vehicles, selectedVehicleId, onSelectVehicle]);

  // 5. Pan smoothly when selectedVehicleId changes or its real coordinates arrive/move
  const lastPannedRef = useRef<{ id: string; lng: number; lat: number } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedVehicleId) return;

    const selected = vehicles.find((v) => v.id === selectedVehicleId);
    const lng = selected?.longitude ?? selected?.lastLongitude;
    const lat = selected?.latitude ?? selected?.lastLatitude;

    if (lng != null && lat != null) {
      const prev = lastPannedRef.current;
      const isNewSelection = !prev || prev.id !== selectedVehicleId;
      const movedOutOfView = !map.getBounds().contains([lng, lat]);
      const movedFar =
        prev && (Math.abs(prev.lng - lng) > 0.0008 || Math.abs(prev.lat - lat) > 0.0008);

      if (isNewSelection || movedOutOfView || movedFar) {
        lastPannedRef.current = { id: selectedVehicleId, lng, lat };
        map.flyTo({
          center: [lng, lat],
          zoom: Math.max(map.getZoom(), 15.8),
          essential: true,
          duration: 600,
        });
      }
    }
  }, [selectedVehicleId, vehicles]);

  const handleZoomIn = () => mapRef.current?.zoomIn({ duration: 300 });
  const handleZoomOut = () => mapRef.current?.zoomOut({ duration: 300 });
  const handleResetNorth = () =>
    mapRef.current?.easeTo({ bearing: 0, pitch: is3D ? 48 : 0, duration: 400 });

  const handleFitVehicles = () => {
    const map = mapRef.current;
    if (!map) return;
    const coords = vehicles
      .map((v) => [v.longitude ?? v.lastLongitude, v.latitude ?? v.lastLatitude] as [number, number])
      .filter(([lng, lat]) => lng != null && lat != null);

    if (coords.length === 0) {
      map.flyTo({ center: ENV_CENTER, zoom: 15 });
      return;
    }
    if (coords.length === 1) {
      map.flyTo({ center: coords[0], zoom: 16 });
      return;
    }
    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(coords[0], coords[0])
    );
    map.fitBounds(bounds, { padding: 70, maxZoom: 16.5 });
  };

  const selectedVehicle = vehicles.find(
    (v) =>
      v.id === selectedVehicleId &&
      v.dutyStatus !== "NOT_ON_DUTY" &&
      v.trackingStatus !== "NOT_ON_DUTY"
  );
  const selectedIsMoving = (selectedVehicle?.speed || 0) > 1.5 || selectedVehicle?.isMoving;

  return (
    <div className="relative w-full h-full min-h-[420px] rounded-2xl overflow-hidden bg-slate-200 border border-slate-200/80">
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

      {/* Left Map Controls (matching mockup) */}
      <div className="absolute left-3 top-3 z-10 flex flex-col space-y-1.5">
        <button
          type="button"
          onClick={handleResetNorth}
          className="w-9 h-9 bg-white/95 hover:bg-white text-slate-700 rounded-xl shadow-md border border-slate-200/80 flex items-center justify-center transition"
          title="Reset Compass"
        >
          <Compass className="w-4 h-4 text-rose-500" />
        </button>
        <div className="bg-white/95 rounded-xl shadow-md border border-slate-200/80 flex flex-col overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            className="w-9 h-9 hover:bg-slate-100 text-slate-700 flex items-center justify-center border-b border-slate-200/70 transition"
            title="Zoom In"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            className="w-9 h-9 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition"
            title="Zoom Out"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={handleFitVehicles}
          className="w-9 h-9 bg-white/95 hover:bg-white text-slate-700 rounded-xl shadow-md border border-slate-200/80 flex items-center justify-center transition"
          title="Center on Fleet"
        >
          <Crosshair className="w-4 h-4 text-blue-600" />
        </button>
      </div>

      {/* Floating Selected Vehicle Card (matching mockup's PM-12 card) */}
      {showFloatingPopup && selectedVehicle && (
        <div className="absolute top-3 right-3 z-10 w-60 bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/90 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              <span className="font-extrabold text-sm text-slate-900">
                {selectedVehicle.vehicleNumber}
              </span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                selectedVehicle.trackingStatus === "ONLINE"
                  ? selectedIsMoving
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-blue-100 text-blue-700"
                  : selectedVehicle.trackingStatus === "TRACKING_INTERRUPTED"
                  ? "bg-rose-100 text-rose-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {selectedVehicle.trackingStatus === "ONLINE"
                ? selectedIsMoving
                  ? "Moving"
                  : "Stopped"
                : selectedVehicle.trackingStatus === "TRACKING_INTERRUPTED"
                ? "Interrupted"
                : selectedVehicle.trackingStatus}
            </span>
          </div>

          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex items-center space-x-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate font-medium">
                {selectedVehicle.currentYard?.name ||
                  (selectedVehicle.latitude
                    ? `${selectedVehicle.latitude.toFixed(4)}, ${selectedVehicle.longitude.toFixed(4)}`
                    : "Port Terminal")}
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Gauge className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-800">
                {(selectedVehicle.speed || 0).toFixed(1)} km/h
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {selectedVehicle.secondsSinceLastUpdate != null
                  ? selectedVehicle.secondsSinceLastUpdate < 10
                    ? "Updated just now"
                    : `${selectedVehicle.secondsSinceLastUpdate}s ago`
                  : "Waiting for GPS"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left Status Legend (matching mockup) */}
      {showLegend && (
        <div className="absolute bottom-3 left-3 z-10 bg-slate-900/80 backdrop-blur-md text-white px-3.5 py-2 rounded-xl flex items-center space-x-4 text-[11px] font-semibold shadow-lg border border-white/10">
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span>Moving</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
            <span>Stopped</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Stale</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
            <span>Interrupted</span>
          </div>
        </div>
      )}
    </div>
  );
}
