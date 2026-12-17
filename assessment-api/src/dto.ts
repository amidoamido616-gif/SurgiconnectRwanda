import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsEmail,
  IsIn,
  IsInt,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from "class-validator";

const trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class Credentials {
  @ApiProperty({
    example: "patient@example.com",
    format: "email",
    maxLength: 254,
  })
  @trim()
  @IsEmail()
  @MaxLength(254)
  email!: string;
  @ApiProperty({
    format: "password",
    minLength: 12,
    maxLength: 128,
    example: "Example-only-7482!",
  })
  @IsString()
  @Length(12, 128)
  password!: string;
}
export class HospitalInput {
  @ApiProperty({ example: "Kigali Demo Clinic", minLength: 2, maxLength: 100 })
  @trim()
  @IsString()
  @Length(2, 100)
  name!: string;
  @ApiProperty({ example: "Gasabo", minLength: 2, maxLength: 60 })
  @trim()
  @IsString()
  @Length(2, 60)
  district!: string;
}
export class RequestInput {
  @ApiProperty({ example: 1, minimum: 1, type: "integer" })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  hospitalId!: number;
  @ApiProperty({ example: "General surgery", minLength: 2, maxLength: 100 })
  @trim()
  @IsString()
  @Length(2, 100)
  service!: string;
}
export class Decision {
  @ApiProperty({ enum: ["accepted", "declined"], example: "accepted" })
  @IsIn(["accepted", "declined"])
  status!: "accepted" | "declined";
}
