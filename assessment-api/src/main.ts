import "reflect-metadata";
import { Controller, Get, Module, ValidationPipe } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { ApiTags, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import helmet from "helmet";
import { Database } from "./database";
import { AccessGuard } from "./access";
import { AuthController } from "./auth.controller";
import { HospitalsController } from "./hospitals.controller";
import { RequestsController } from "./requests.controller";
import { Endpoint } from "./docs";

@ApiTags("4 · Operations")
@Controller()
class Health {
  constructor(private db: Database) {}
  @Get("health")
  @Endpoint("public", "Check API and database connectivity", 200, {
    status: "ok",
  })
  async check() {
    await this.db.prepare("SELECT id FROM hospitals LIMIT 1").get();
    return { status: "ok" };
  }
}
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }])],
  controllers: [
    AuthController,
    HospitalsController,
    RequestsController,
    Health,
  ],
  providers: [
    Database,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
class AppModule {}
export async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ["error", "warn"],
  });
  app.enableShutdownHooks();
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  const config = new DocumentBuilder()
    .setTitle("SurgiConnect Rwanda · Referral API")
    .setVersion("1.0")
    .setDescription(
      "Training only. Use fictional records. Register a patient or sign in with a provisioned coordinator. Paste only accessToken into Authorize. Sessions last one hour. Coordinator review is administrative, not a clinical decision.",
    )
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "Opaque" })
    .build();
  const spec = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("docs", app, spec, {
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true,
    },
  });
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
  );
  return app;
}
if (require.main === module)
  bootstrap().then(async (app) =>
    console.log(
      "Database:",
      process.env.DATABASE_URL ? "PostgreSQL" : "SQLite",
      "Swagger:",
      (await app.getUrl()) + "/docs",
    ),
  );
