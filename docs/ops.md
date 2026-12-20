# Operaciones — carta-para-ti

## Backups de PostgreSQL (Railway)

- Las cartas cifradas y las cuentas viven solo en la base. Sin backup no hay recuperación.
- Las **llaves** no están en el servidor; el autor debe conservarlas (export local / archivo / otro canal).

### Backup manual con pg_dump

```bash
export DATABASE_URL="postgresql://..."   # URL de Railway (privada)
pg_dump "$DATABASE_URL" --no-owner --format=custom -f backup-$(date +%Y%m%d-%H%M).dump
```

Guarda el `.dump` fuera de la plataforma.

### Restore

```bash
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backup-YYYYMMDD-HHMM.dump
```

Reinicia el servicio de la API después.

### Panel de Railway

Usa la pestaña de Backups / Snapshots del servicio Postgres cuando esté disponible. Programa backups periódicos.

## Notas de seguridad SSL

En `server/src/db.js`, si `DATABASE_SSL=true` se usa `{ rejectUnauthorized: false }`. Esto es habitual en entornos Railway/managed donde el certificado intermedio no está en el trust store del contenedor. El riesgo es MITM en la conexión a la base; en la práctica Railway aísla la red. Si el proveedor publica un CA bundle, preferir verificación estricta.

## Smoke post-deploy

Ver checklist en el README principal.
