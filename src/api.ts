export type Entry = Record<string, unknown> & { id: number };
export type Facility = {
  id: number;
  name: string;
  province: string;
  district: string;
  lat: number;
  lng: number;
  services: string[];
  photo: string;
  category: string;
  availability: string;
  insurance: string[];
  accessibility: string[];
  address: string;
  phone: string;
  email: string;
  website: string;
  hours: string;
  referral: string;
  verified: string;
  sector: string;
  cell: string;
  slug: string;
};
export type Directory = {
  hospitals: Facility[];
  counts: Record<string, number | null> & { published_at?: string };
  demo: boolean;
};
export type Session = {
  access: string;
  refresh: string;
  user: {
    id: number;
    profession?: string;
    patient_code?: string;
    full_name?: string;
    avatar?: string;
    verification?: string;
    username: string;
    role: string;
    hospital: number | null;
    language: string;
  };
};
export type Page = {
  results: Entry[];
  count: number;
  next: string | null;
  previous: string | null;
};
export async function request<T>(
  path: string,
  token?: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: {
      ...(path === "auth/resume/" ? { "X-SurgiConnect": "resume" } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 403 && path === "auth/login/")
      location.assign("/403");
    const payload = await response.json().catch(() => null);
    const message =
      payload?.detail ||
      (payload &&
        Object.entries(payload)
          .map(([key, value]) => key + " · " + String(value))
          .join(" / "));
    throw new Error(
      (response.status === 403
        ? "Access denied. "
        : response.status === 400
          ? "Validation failed. "
          : "") +
        (message ||
          (response.status >= 500
            ? "The service is temporarily unavailable."
            : "The request could not be completed.")),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
