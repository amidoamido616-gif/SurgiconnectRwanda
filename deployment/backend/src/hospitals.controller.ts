import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Database } from "./database";
import { Endpoint, hospital } from "./docs";
import { HospitalInput } from "./dto";
import { Id, required, write } from "./records";
@ApiTags("2 · Hospitals")
@Controller("hospitals")
export class HospitalsController {
  constructor(private db: Database) {}
  @Get()
  @Endpoint("signed", "List hospitals", 200, [hospital])
  list() {
    return this.db.prepare("SELECT * FROM hospitals ORDER BY name").all();
  }
  @Get(":id")
  @Endpoint("signed", "Read a hospital", 200, hospital, 404)
  async one(@Id() id: number) {
    return required(
      await this.db.prepare("SELECT * FROM hospitals WHERE id=?").get(id),
    );
  }
  @Post()
  @Endpoint("coordinator", "Create a hospital (coordinator)", 201, hospital, 409)
  async create(@Body() input: HospitalInput) {
    return write(() =>
      this.db
        .prepare("INSERT INTO hospitals(name,district) VALUES(?,?) RETURNING *")
        .get(input.name, input.district),
    );
  }
  @Put(":id")
  @Endpoint("coordinator", "Update a hospital (coordinator)", 200, hospital, 404, 409)
  async update(@Id() id: number, @Body() input: HospitalInput) {
    return required(
      await write(() =>
        this.db
          .prepare(
            "UPDATE hospitals SET name=?,district=? WHERE id=? RETURNING *",
          )
          .get(input.name, input.district, id),
      ),
    );
  }
  @Delete(":id")
  @HttpCode(204)
  @Endpoint(
    "coordinator",
    "Delete an unreferenced hospital (coordinator)",
    204,
    undefined,
    404,
    409,
  )
  async remove(@Id() id: number) {
    required(
      await write(() =>
        this.db
          .prepare("DELETE FROM hospitals WHERE id=? RETURNING id")
          .get(id),
      ),
    );
  }
}
