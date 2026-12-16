import type { Directory, Facility } from "../api";

function example(
  id: number,
  name: string,
  province: string,
  district: string,
  lat: number,
  lng: number,
  services: string[],
): Facility {
  return {
    id,
    name,
    province,
    district,
    lat,
    lng,
    services,
    slug: "demo-" + id,
    category: "Demo hospital",
    availability: "Illustrative services only. Availability is unknown.",
    photo: "",
    insurance: [],
    accessibility: [],
    address: "",
    phone: "",
    email: "",
    website: "",
    hours: "",
    referral: "",
    verified: "",
    sector: "",
    cell: "",
  };
}
export const sampleDirectory: Directory = {
  demo: true,
  counts: {},
  hospitals: [
    example(1, "Demo Hillside", "Kigali", "Gasabo", -1.91, 30.1, [
      "General Surgery",
      "Orthopedic Surgery",
    ]),
    example(2, "Demo Valley", "Eastern", "Kayonza", -1.95, 30.55, [
      "General Surgery",
    ]),
    example(3, "Demo Summit", "Northern", "Musanze", -1.5, 29.63, [
      "Pediatric Surgery",
    ]),
    example(4, "Demo Lakeside", "Western", "Karongi", -2.06, 29.36, [
      "Ophthalmic Surgery",
    ]),
    example(5, "Demo Gardens", "Southern", "Huye", -2.6, 29.74, [
      "ENT Surgery",
      "General Surgery",
    ]),
  ],
};
