import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Database } from "./database";
import { Actor, Current } from "./access";
import { Endpoint, referral } from "./docs";
import { Decision, RequestInput } from "./dto";
import { Id, required, write } from "./records";

const fields =
  'id,patient_id AS "patientId",hospital_id AS "hospitalId",service,status,created_at AS "createdAt"';
@ApiTags("3 · Surgical requests")
@Controller("requests")
export class RequestsController {
  constructor(private db: Database) {}
  private async destination(id: number) {
    required(
      await this.db.prepare("SELECT id FROM hospitals WHERE id=?").get(id),
    );
  }
  private async pending(actor: Actor, id: number) {
    if ((await this.one(actor, id)).status !== "pending")
      throw new ConflictException("A reviewed request cannot be changed");
  }
  @Get()
  @Endpoint("signed", "List your requests or the full coordinator queue", 200, [
    referral,
  ])
  list(@Current() actor: Actor) {
    return this.db
      .prepare(
        `SELECT ${fields} FROM requests WHERE ?='coordinator' OR patient_id=? ORDER BY id DESC`,
      )
      .all(actor.role, actor.id);
  }
  @Get(":id")
  @Endpoint("signed", "Read one visible request", 200, referral, 404)
  async one(@Current() actor: Actor, @Id() id: number) {
    return required(
      await this.db
        .prepare(
          `SELECT ${fields} FROM requests WHERE id=? AND (?='coordinator' OR patient_id=?)`,
        )
        .get(id, actor.role, actor.id),
    );
  }
  @Post()
  @Endpoint("patient", "Create a surgical request (patient)", 201, referral, 404, 409)
  async create(@Current() actor: Actor, @Body() input: RequestInput) {
    await this.destination(input.hospitalId);
    return write(() =>
      this.db
        .prepare(
          `INSERT INTO requests(patient_id,hospital_id,service) VALUES(?,?,?) RETURNING ${fields}`,
        )
        .get(actor.id, input.hospitalId, input.service),
    );
  }
  @Put(":id")
  @Endpoint(
    "patient",
    "Update your pending request (patient)",
    200,
    referral,
    404,
    409,
  )
  async replace(
    @Current() actor: Actor,
    @Id() id: number,
    @Body() input: RequestInput,
  ) {
    await this.pending(actor, id);
    await this.destination(input.hospitalId);
    return required(
      await write(() =>
        this.db
          .prepare(
            `UPDATE requests SET hospital_id=?,service=? WHERE id=? AND patient_id=? AND status='pending' RETURNING ${fields}`,
          )
          .get(input.hospitalId, input.service, id, actor.id),
      ),
    );
  }
  @Patch(":id/status")
  @Endpoint(
    "coordinator",
    "Accept or decline a pending request (coordinator)",
    200,
    { ...referral, status: "accepted" },
    404,
    409,
  )
  async review(
    @Current() actor: Actor,
    @Id() id: number,
    @Body() input: Decision,
  ) {
    await this.pending(actor, id);
    return required(
      await this.db
        .prepare(
          `UPDATE requests SET status=? WHERE id=? AND status='pending' RETURNING ${fields}`,
        )
        .get(input.status, id),
    );
  }
  @Delete(":id")
  @HttpCode(204)
  @Endpoint(
    "patient",
    "Delete your pending request (patient)",
    204,
    undefined,
    404,
    409,
  )
  async remove(@Current() actor: Actor, @Id() id: number) {
    await this.pending(actor, id);
    required(
      await this.db
        .prepare(
          "DELETE FROM requests WHERE id=? AND patient_id=? AND status='pending' RETURNING id",
        )
        .get(id, actor.id),
    );
  }
}
