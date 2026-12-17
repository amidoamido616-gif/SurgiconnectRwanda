import { applyDecorators } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { Access, Role } from "./access";
export const hospital = {
  id: 1,
  name: "Kigali Demo Clinic",
  district: "Gasabo",
};
export const referral = {
  id: 1,
  patientId: 2,
  hospitalId: 1,
  service: "General surgery",
  status: "pending",
  createdAt: "2026-01-20T10:00:00.000Z",
};
const errors: Record<number, string> = {
  400: "Invalid input",
  401: "Invalid credentials or bearer token",
  403: "Role not permitted",
  404: "Record not found or not visible",
  409: "Duplicate or conflicting record",
  429: "Too many requests",
};
export function Endpoint(
  role: Role | "signed" | "public",
  summary: string,
  status: number,
  example?: unknown,
  ...failures: number[]
) {
  const codes = new Set([400, 429, ...failures]);
  if (role !== "public") codes.add(401);
  if (role === "patient" || role === "coordinator") codes.add(403);
  return applyDecorators(
    Access(role),
    ApiOperation({ summary, description: "Access: " + role }),
    ...(role === "public" ? [] : [ApiBearerAuth()]),
    ApiResponse({
      status,
      description:
        status === 204
          ? "Deleted, no content"
          : status === 201
            ? "Created"
            : "Success",
      ...(example === undefined
        ? {}
        : { content: { "application/json": { example } } }),
    }),
    ...Array.from(codes, (code) =>
      ApiResponse({
        status: code,
        description: errors[code],
        content: {
          "application/json": {
            example: { statusCode: code, message: errors[code] },
          },
        },
      }),
    ),
  );
}
