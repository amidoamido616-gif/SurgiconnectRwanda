import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "node:path";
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
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["error", "warn"],
  });
  app.enableShutdownHooks();
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );
  app.useStaticAssets(join(__dirname, "../web"));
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
      [
        "Training only. Use fictional records. Sessions last one hour.",
        "**Sign in** with POST /api/v1/auth/login. Paste only the returned accessToken into **Authorize**. To switch roles, log out in Authorize and enter the other token.",
        "**Hospitals** &#8212; Sign in as a provisioned coordinator to create, update or delete. Only hospitals without linked requests can be deleted.",
        "**Surgical requests** &#8212; Register and sign in as a patient. Get a hospitalId from GET /api/v1/hospitals. You can update or delete only your own pending requests. Coordinator review is administrative and locks the request.",
        "**Try CRUD** &#8212; Execute POST to create, then use the returned id for GET, PUT and DELETE. PUT requires all input fields. A 204 response confirms deletion.",
      ].join("\n\n"),
    )
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "Opaque" })
    .build();
  const spec = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("docs", app, spec, {
    swaggerOptions: {
      persistAuthorization: false,
      tryItOutEnabled: true,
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
