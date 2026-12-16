import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import type { Facility } from "./api";
export default function MapView({
  rows,
  select,
}: {
  rows: Facility[];
  select: (s: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const map = L.map(el.current!, {
      scrollWheelZoom: false,
      maxZoom: 16,
      minZoom: 6,
    }).setView([-1.95, 29.88], 7);
    let live = true;
    map.attributionControl.addAttribution(
      '<a href="https://www.geoboundaries.org/">geoBoundaries · The Rwanda Geo Portal / Open Data Rwanda</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
    );
    Promise.all(
      [1, 2].map((n) => fetch("/adm" + n + ".json").then((r) => r.json())),
    )
      .then(([p, d]) => {
        if (!live) return;
        const provinces = L.geoJSON(p, {
          interactive: false,
          style: { weight: 2, color: "#087f8c", fillOpacity: 0 },
        });
        L.geoJSON(d, {
          style: {
            fillColor: "#14b8a6",
            fillOpacity: 0.18,
            color: "#649ca4",
            weight: 1,
          },
          onEachFeature: (f, l) => {
            const name = f.properties.shapeName;
            l.bindTooltip(name).on("click", () => select(name));
          },
        }).addTo(map);
        provinces.addTo(map);
        map.fitBounds(provinces.getBounds(), { padding: [12, 12] });
      })
      .catch(() => {
        if (live) fail(true);
      });
    const group = L.markerClusterGroup();
    for (const h of rows) {
      const node = document.createElement("a");
      node.href = "#facility-" + h.id;
      if (location.hash === "#workspace")
        node.addEventListener("click", (e) => {
          e.preventDefault();
          document.getElementById("facility-" + h.id)?.scrollIntoView();
        });
      node.textContent =
        h.name + " · " + h.district + " — " + h.services.join(", ");
      group.addLayer(
        L.marker([h.lat, h.lng], {
          title: h.name,
          icon: L.divIcon({ className: "pin", html: "+", iconSize: [26, 26] }),
        }).bindPopup(node),
      );
    }
    group.addTo(map);
    return () => {
      live = false;
      map.remove();
    };
  }, [rows, select]);
  return (
    <>
      {failed && <p role="alert">Map unavailable</p>}
      <div ref={el} className="geo" />
    </>
  );
}
