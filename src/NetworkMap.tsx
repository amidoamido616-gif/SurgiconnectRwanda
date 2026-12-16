import { useEffect, useState } from "react";
import MapView from "./Map";
import { request, type Directory } from "./api";

export default function NetworkMap() {
  const [data, set] = useState<Directory>(),
    [district, select] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    request<Directory>("public/")
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!data)
    return (
      <div
        className="skeleton"
        role="status"
        aria-label="Loading hospital locations"
      />
    );
  const rows = data.hospitals.filter(
    (h) => !district || h.district === district,
  );
  return (
    <section className="card">
      <h2>Published surgical services</h2>
      <p>
        Select a district to filter the directory. Only locations approved for
        publication appear here.
      </p>
      <MapView rows={data.hospitals} select={select} />
      {district && (
        <button className="btn outline" onClick={() => select("")}>
          {district} · Show all districts
        </button>
      )}
      {!rows.length && <p>No published hospitals in this view.</p>}
      {rows.map((h) => (
        <article key={h.id} id={"facility-" + h.id}>
          <h3>{h.name}</h3>
          <p>
            {h.district} · {h.services.join(", ")}
          </p>
          <p>
            {h.phone} · Updated {h.verified.slice(0, 10)}
          </p>
        </article>
      ))}
    </section>
  );
}
