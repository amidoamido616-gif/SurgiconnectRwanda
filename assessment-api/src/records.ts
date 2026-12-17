import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  Param,
  ParseIntPipe,
  PipeTransform,
} from "@nestjs/common";
class PositiveId implements PipeTransform {
  transform(value: number) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647)
      throw new BadRequestException("Use a positive integer ID");
    return value;
  }
}
export const Id = () => Param("id", ParseIntPipe, new PositiveId());
export function required<T>(row: T | undefined): T {
  if (!row) throw new NotFoundException("Record not found");
  return row;
}
export async function write<T>(op: () => T) {
  try {
    return await op();
  } catch (error) {
    if (
      (error instanceof Error &&
        "code" in error &&
        ["23001", "23503", "23505"].includes(String(error.code))) ||
      (error instanceof Error &&
        /UNIQUE constraint failed|FOREIGN KEY constraint failed/.test(
          error.message,
        ))
    )
      throw new ConflictException("Duplicate or referenced record");
    throw error;
  }
}
