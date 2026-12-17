import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Post,
  UnauthorizedException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { randomBytes } from "node:crypto";
import { Actor, Current, digest } from "./access";
import { Credentials } from "./dto";
import { Endpoint } from "./docs";
import { Database } from "./database";
import { hash, matches } from "./password";

@ApiTags("1 · Accounts")
@Controller("auth")
@Throttle({ default: { limit: 12, ttl: 60000 } })
export class AuthController {
  constructor(private db: Database) {}
  @Post("register")
  @Endpoint(
    "public",
    "Register a patient",
    201,
    { id: 2, email: "patient@example.com", role: "patient" },
    409,
  )
  async register(@Body() input: Credentials) {
    const row = await this.db
      .prepare(
        "INSERT INTO users(email,password_hash) VALUES(?,?) ON CONFLICT(email) DO NOTHING RETURNING id,email,role",
      )
      .get(input.email.toLowerCase(), await hash(input.password));
    if (!row) throw new ConflictException("Email already registered");
    return row;
  }
  @Post("login")
  @HttpCode(200)
  @Endpoint(
    "public",
    "Sign in and copy accessToken into Authorize",
    200,
    { accessToken: "<64 hex characters>", expiresIn: 3600, role: "patient" },
    401,
  )
  async login(@Body() input: Credentials) {
    const user = await this.db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(input.email.toLowerCase());
    const valid = await matches(
      input.password,
      user?.password_hash as string | undefined,
    );
    if (!user || !valid) throw new UnauthorizedException("Invalid credentials");
    const token = randomBytes(32).toString("hex");
    await this.db
      .prepare("DELETE FROM sessions WHERE expires<=?")
      .run(Date.now());
    await this.db
      .prepare("INSERT INTO sessions(digest,user_id,expires) VALUES(?,?,?)")
      .run(digest(token), user.id, Date.now() + 3600000);
    return { accessToken: token, expiresIn: 3600, role: user.role };
  }
  @Post("logout")
  @HttpCode(204)
  @Endpoint("signed", "Revoke the current session", 204)
  async logout(@Current() actor: Actor) {
    await this.db
      .prepare("DELETE FROM sessions WHERE digest=?")
      .run(actor.digest);
  }
}
