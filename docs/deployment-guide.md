# API deployment and verification

## Running on the assessment computer

From the repository root use Python 3.12 in a virtual environment.

```sh
python -m pip install -r backend/requirements.txt
python backend/assessment_server.py
```

On this Windows workspace **Start Assessment API.cmd** also starts the service. Leave the server running. Waitress listens only on 127.0.0.1 and applies migrations before loading fictional records into backend/assessment.sqlite3. The portal on port 5173 uses its own backend on port 8000. Changes in the assessment database stay isolated.

- [API base](http://127.0.0.1:8081/api/v1/) requires authentication.
- [Database health](http://127.0.0.1:8081/api/v1/health/) is public.
- [Swagger UI](http://127.0.0.1:8081/api/v1/docs/) loads the [JSON specification](http://127.0.0.1:8081/api/v1/openapi.json) and bundled assets.
- In another terminal run `python deployment/check_assessment.py` to verify the service.

Never publish the training server or its database. Stop a foreground instance with Ctrl+C.

## Hosted deployment pending

An authorized Railway project, persistent PostgreSQL instance and HTTPS domain are required for this deployment option. Follow the [Railway configuration reference](https://docs.railway.com/config-as-code/reference) and [health check guide](https://docs.railway.com/guides/healthchecks).

1. Connect the approved repository revision, select /backend as service root and /backend/railway.json as the configuration file. Verify the build uses [Dockerfile](../backend/Dockerfile) and the pre-deploy migration command. Keep the database private. Take a restorable backup before migrations.
2. Set service variables from [the template](../backend/.env.example) in the host's secret manager. The project reads process variables directly. Set DEMO_MODE=0 and USE_SQLITE=0. Generate a unique random DJANGO_SECRET_KEY and an independent ACCOUNT_ENCRYPTION_KEY with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` in a private terminal. Preserve the encryption key across releases. Store a separate backup key securely.
3. Map PostgreSQL database, host, user, password and port to POSTGRES_DB, POSTGRES_HOST, POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_PORT. Use verify-full with a hostname matching the database certificate and install the issuer CA, setting PGSSLROOTCERT to its path. Confirm TLS support before deployment.
4. Set ALLOWED_HOSTS to the assigned API hostname and healthcheck.railway.app separated by a comma without spaces. Configure PORTAL_URL for the approved HTTPS portal. Only enable TRUST_TLS_PROXY=1 behind a trusted proxy that overwrites forwarded protocol headers. Supply authorized SMTP and SMS settings. Keep real patient data out of assessment environments.
5. Run `python manage.py check --deploy` in the service environment and resolve warnings. The release runs `python manage.py migrate --noinput` and starts Gunicorn on PORT. Verify /api/v1/health/ before directing traffic. Run `python manage.py deliver_alerts --watch` as a separate worker with the same secrets and database and no HTTP health check. Use `python manage.py invite_superadmin USERNAME EMAIL FIRST_NAME LAST_NAME` only for the approved initial administrator. Complete the private invitation and MFA setup.
6. From another network, substitute the real domain in these read-only tests. Record the deployment revision and responses with the submission. Never include tokens or passwords.

```sh
curl -i https://YOUR-DOMAIN/api/v1/health/
curl -i https://YOUR-DOMAIN/api/v1/equipment/
curl -i https://YOUR-DOMAIN/api/v1/public/
curl -i https://YOUR-DOMAIN/api/v1/openapi.json
```

Expect HTTP 200 with database connected, HTTP 401 for anonymous equipment access, HTTP 200 with demo false and HTTP 200 with OpenAPI JSON respectively. The submitted base URL should end in /api/v1/. If checks fail, withhold traffic, review logs and restore the previous compatible release. Assess schema compatibility before a database rollback. Test recovery on a separate instance.
