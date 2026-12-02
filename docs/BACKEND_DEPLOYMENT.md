# Deploy the PRime backend to Railway

The PRime project uses a Django service named `backend` and a separate
PostgreSQL service. Keep the Django service root set to `/backend` and
its `DATABASE_URL` pointed at the existing PostgreSQL service.

## Service commands

```text
Build       python manage.py collectstatic --noinput
Pre-deploy  python manage.py migrate --noinput
Start       gunicorn config.wsgi:application --bind 0.0.0.0:$PORT
Health      /api/health/
```

Railpack installs dependencies from `backend/requirements.txt`. Apply
migrations before switching traffic to the deployment. The exercise data
migration creates the starter muscle groups, equipment, and exercise library
on a fresh database. In an existing database it fills missing entries and
keeps existing IDs, custom exercises, and system exercise metadata. The
`seed_exercises` command is also safe to rerun as a repair step.
[Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command)

## Environment

```dotenv
SECRET_KEY=<existing-production-secret>
DEBUG=False
ALLOWED_HOSTS=<your-service>.up.railway.app
DATABASE_URL=${{Postgres.DATABASE_URL}}
CORS_ALLOWED_ORIGINS=https://localhost,https://<your-web-domain>
CSRF_TRUSTED_ORIGINS=https://<your-web-domain>
GOOGLE_WEB_CLIENT_ID=<web-client-id>.apps.googleusercontent.com
GOOGLE_ANDROID_CLIENT_ID=<android-client-id>.apps.googleusercontent.com
```

Use only deployed web origins in the production allowlist.
`https://localhost` is the Capacitor Android origin and is included by
Django. CORS allows the `X-Prime-Timezone` header for local calendar dates.
Django accepts Railway's public HTTPS forwarding header and issues secure
session and CSRF cookies in production. Django redirects HTTP requests to
HTTPS and sends a seven-day HSTS policy on HTTPS responses. The public
`/api/health/` route accepts Railway's HTTP probe. Railway deployments allow
`healthcheck.railway.app` plus the service's private hostname.
[Railway healthchecks](https://docs.railway.com/deployments/healthchecks)

Set `SECRET_KEY` and database credentials through Railway variables. Keep
the existing `SECRET_KEY` for a normal deployment so active PRime sessions
remain valid.

## Verify after deployment

Check that `https://<your-service>.up.railway.app/api/health/` returns HTTP
200 and JSON containing `"status":"ok"`. Run an authenticated exercise
library request to verify routing, authentication, and seeded database
access. Verify the Android origin with an OPTIONS request and confirm that
an unrelated origin receives no CORS allow-origin header.

Set the APK's `VITE_API_BASE_URL` to the verified HTTPS API URL with the
`/api/` suffix, then build and sync Capacitor. The API URL and Google web
client ID are compiled into the APK.
