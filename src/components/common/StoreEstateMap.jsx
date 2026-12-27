import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Layers, Search, Crosshair, ChevronRight } from 'lucide-react';

const TILE_PROVIDERS = {
  osm: {
    label: 'Street',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors'
  },
  esriStreet: {
    label: 'Roads',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri'
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery'
  }
};

function getStoreColor(store) {
  const status = String(store?.status || '').toLowerCase();
  if (store?.halalCertified || status === 'passed') return '#10b981'; // Emerald
  if (status.includes('l3') || status.includes('critical') || status.includes('fail')) return '#e11d48'; // Crimson
  return '#f59e0b'; // Amber (Pending / Review)
}

function createPinIcon(color) {
  return L.divIcon({
    className: 'kfc-hq-map-pin',
    html: `<div style="
      width: 14px;
      height: 14px;
      border-radius: 9999px;
      background: ${color};
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
    "></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    popupAnchor: [0, -9]
  });
}

function escapeHtml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function StoreEstateMap({ stores = [], onOpenStores }) {
  const [tileMode, setTileMode] = useState('osm');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const markersLayerRef = useRef(null);

  const mappableStores = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stores.filter((s) => {
      const lat = Number(s?.lat);
      const lng = Number(s?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return false;
      }

      const isPassed = Boolean(s?.halalCertified || String(s?.status || '').toLowerCase() === 'passed');
      const isFailed = String(s?.status || '').toLowerCase().includes('fail');

      if (statusFilter === 'PASSED' && !isPassed) return false;
      if (statusFilter === 'FAILED' && !isFailed) return false;
      if (statusFilter === 'PENDING' && (isPassed || isFailed)) return false;

      if (q) {
        return (
          String(s?.name || '').toLowerCase().includes(q) ||
          String(s?.branchCode || '').toLowerCase().includes(q) ||
          String(s?.franchisee || '').toLowerCase().includes(q) ||
          String(s?.postcode || '').toLowerCase().includes(q) ||
          String(s?.address || '').toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [stores, statusFilter, searchQuery]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [53.4, -2.1],
      zoom: 6,
      zoomControl: false,
      attributionControl: true
    });

    const cfg = TILE_PROVIDERS.osm;
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Swap map tile provider cleanly
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_PROVIDERS[tileMode] || TILE_PROVIDERS.osm;
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19
    }).addTo(map);
  }, [tileMode]);

  // Render filtered store pins
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    mappableStores.forEach((store) => {
      const lat = Number(store.lat);
      const lng = Number(store.lng);
      const color = getStoreColor(store);
      const statusLabel = store.halalCertified ? 'Certified' : store.status || 'Pending';

      const marker = L.marker([lat, lng], { icon: createPinIcon(color) });
      marker.bindPopup(`
        <div style="font-family: Inter, system-ui, sans-serif; min-width: 200px; padding: 2px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px;">
            <span style="font-size:10px; font-weight:700; background:#f1f5f9; color:#334155; padding:2px 6px; border-radius:6px;">
              #${escapeHtml(store.branchCode || '—')}
            </span>
            <span style="font-size:10px; font-weight:700; color:${color};">
              ● ${escapeHtml(statusLabel)}
            </span>
          </div>
          <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:2px;">
            ${escapeHtml(store.name)}
          </div>
          <div style="font-size:11px; color:#475569; margin-bottom:4px;">
            ${escapeHtml(store.address)}${store.postcode ? `, ${escapeHtml(store.postcode)}` : ''}
          </div>
          <div style="font-size:11px; font-weight:600; color:#64748b; border-top:1px solid #f1f5f9; padding-top:4px;">
            Franchisee: <span style="color:#0f172a;">${escapeHtml(store.franchisee || 'Independent')}</span>
          </div>
        </div>
      `);
      marker.addTo(layer);
    });
  }, [mappableStores]);

  const handleResetView = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (mappableStores.length > 0 && mappableStores.length <= 20) {
      const bounds = L.latLngBounds(mappableStores.map((s) => [Number(s.lat), Number(s.lng)]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    } else {
      map.setView([53.4, -2.1], 6);
    }
  };

  return (
    <div className="bg-white/95 backdrop-blur-xs rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#c8102e]" />
              <h3 className="text-base font-extrabold text-slate-900">
                UK KFC Store Estate Map
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Live geographic overview of {mappableStores.length} mapped KFC stores across the UK
            </p>
          </div>
          {onOpenStores && (
            <button
              type="button"
              onClick={onOpenStores}
              className="text-xs font-bold text-[#c8102e] hover:text-[#a60d26] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>All Stores</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Compact Filter + Search + Layer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[170px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search store, postcode, or franchisee..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#c8102e] focus:outline-none text-slate-800"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'PASSED', label: 'Certified' },
              { id: 'PENDING', label: 'Pending' },
              { id: 'FAILED', label: 'Failed' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
            <Layers className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 hidden sm:block" />
            {Object.entries(TILE_PROVIDERS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTileMode(key)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  tileMode === key
                    ? 'bg-[#c8102e] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cfg.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div className="relative flex-1 min-h-[360px] sm:min-h-[410px] w-full">
        <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-0" />

        {/* Reset UK View Floating Button */}
        <button
          type="button"
          onClick={handleResetView}
          title="Center UK Map"
          className="absolute top-3 right-3 z-[400] bg-white/95 hover:bg-white text-slate-700 hover:text-[#c8102e] p-2 rounded-xl shadow-md border border-slate-200/90 transition-colors cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
        </button>

        {/* Legend Pill */}
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-xl shadow-md border border-slate-200/90 flex items-center gap-3 text-[11px] font-semibold text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Certified
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
            Failed
          </span>
        </div>
      </div>
    </div>
  );
}
