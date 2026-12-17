import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createHash } from "node:crypto";
import { Database } from "./database";
export type Role = "patient" | "coordinator";
export type Actor = { id: number; role: Role; digest: string };
export const Access = (role: Role | "public" | "signed") =>
  SetMetadata("access", role);
export const Current = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().actor,
);
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private db: Database,
    private reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const expected = this.reflector.get<string>("access", ctx.getHandler());
    if (expected === "public") return true;
    const req = ctx.switchToHttp().getRequest();
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(
      req.headers.authorization ?? "",
    )?.[1];
    if (!token) throw new UnauthorizedException("Bearer token required");
    const key = digest(token);
    const user = await this.db
      .prepare(
        "SELECT u.id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.digest=? AND s.expires>?",
      )
      .get(key, Date.now());
    if (!user) throw new UnauthorizedException("Expired or invalid session");
    if (expected !== "signed" && expected !== user.role)
      throw new ForbiddenException("Role not permitted");
    req.actor = { ...user, digest: key };
    return true;
  }
}
