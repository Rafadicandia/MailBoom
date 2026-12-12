# Plan de Arquitectura: MailBoom Unificado con Docker

## Objetivo
Ejecutar **backend (Spring Boot)** + **frontend (Angular)** + **base de datos (PostgreSQL)** con **un solo comando** (`docker compose up`), sin perder la capacidad de desarrollo independiente.

---

## Estado actual (implementado)

| Componente | Tech Stack | Puerto | Docker | Estado |
|------------|------------|--------|--------|--------|
| **MailBoom/api** | Spring Boot 3 + Java 21 + Maven | 8080 | ✅ `Dockerfile` + `docker-compose.yml` | Implementado |
| **mailboom-frontend** | Angular 19 + TypeScript | 4200 | ✅ `Dockerfile` + `nginx.conf` | Implementado |
| **PostgreSQL** | 15-alpine | 5432 | ✅ En `docker-compose.yml` | Implementado |

Todo el stack vive en el mono-repo `MailBoom/`:

```
MailBoom/                    ← Directorio raíz (mono-repo)
├── docker-compose.yml       ← Orquestador principal (3 servicios: postgres, backend, frontend)
├── .env.example             ← Variables de entorno unificadas
├── ARQUITECTURA_MAILBOOM_DOCKER.md  ← Este documento
├── backend/                 ← MailBoom/api (existente, movido de api/ a backend/)
│   ├── Dockerfile           ← Multi-stage Maven
│   ├── .dockerignore
│   ├── pom.xml, mvnw, src/
│   └── .env                 ← NO commitear (secretos locales)
├── frontend/                ← Angular 19 (copia del repo mailboom-frontend)
│   ├── Dockerfile           ← Multi-stage: build + nginx
│   ├── nginx.conf           ← Proxy API + SPA fallback
│   ├── .dockerignore
│   ├── package.json, angular.json, src/
│   └── dist/
└── postgres/                ← Datos persistentes vía volumen
```

### Servicios en `docker-compose.yml`

```yaml
services:
  postgres:
    image: postgres:15-alpine
    environment: [POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD]
    volumes: [postgres-data:/var/lib/postgresql/data]
    healthcheck: pg_isready

  backend:
    build: ./backend
    ports: ["8080:8080"]
    environment:
      - SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/${POSTGRES_DB}
      - SPRING_DATASOURCE_USERNAME=${POSTGRES_USER}
      - SPRING_DATASOURCE_PASSWORD=${POSTGRES_PASSWORD}
      - JWT_SECRET_KEY=${JWT_SECRET_KEY}
      # ... resto de vars AWS, encryption, etc.
    depends_on:
      postgres:
        condition: service_healthy
    networks: [mailboom-network]

  frontend:
    build: ./frontend
    ports: ["4200:80"]          # Nginx en 80 interno, expuesto en 4200
    environment:
      - API_URL=http://backend:8080  # Comunicación interna Docker
    depends_on: [backend]
    networks: [mailboom-network]

networks:
  mailboom-network:

volumes:
  postgres-data:
```

### Frontend Dockerfile (implementado)
Multi-stage: build con Node 20 + served con Nginx Alpine.

### nginx.conf (implementado)
- SPA fallback (`try_files $uri $uri/ /index.html`).
- Proxy de `/api/` al backend (`http://backend:8080/`), elimina CORS al ser mismo origen.
- Soporte WebSocket (`/ws/`) con `proxy_http_version 1.1` y upgrade headers.

---

## Variables de Entorno Unificadas (`.env.example`)

Ya existe en la raíz de `MailBoom/`. Incluye DB, Backend (JWT, encryption, AWS, CORS) y Frontend. Copiar a `.env` y ajustar en cada entorno. Nunca commitear `.env` real.

---

## Comandos de Uso

```bash
# Primera vez / rebuild
docker compose up --build

# Producción (detached)
docker compose up -d

# Logs
docker compose logs -f backend
docker compose logs -f frontend

# Parar todo
docker compose down

# Parar + borrar volúmenes (reset DB)
docker compose down -v
```

---

## Desarrollo Local (Sin Docker para Hot Reload)

| Componente | Comando | Puerto |
|------------|---------|--------|
| Backend | `./mvnw spring-boot:run` | 8080 |
| Frontend | `npm start` | 4200 |
| DB | `docker compose up postgres` | 5432 |

---

## ✅ Checklist de Implementación

### Fase 1: Preparación (Git)
- [x] Commit cambios actuales en `MailBoom` (rama `main`) — `48886c4`
- [x] Commit cambios actuales en `mailboom-frontend` (rama `whatsapp-endpoints`) — `46bb91f`
- [ ] Crear rama `docker-unification` en ambos y commitear la unificación (este PR)

### Fase 2: Frontend Docker
- [x] Crear `frontend/Dockerfile` (multi-stage)
- [x] Crear `frontend/nginx.conf` (proxy API + SPA)
- [x] Añadir `.dockerignore` en frontend
- [ ] Test: `docker build -t mailboom-frontend ./frontend`

### Fase 3: Docker Compose Unificado
- [x] Crear `docker-compose.yml` en raíz (3 servicios)
- [x] Crear `.env.example` unificado
- [ ] Ajustar `backend/Dockerfile` si es necesario (healthcheck, vars)
- [ ] Test: `docker compose up --build`

### Fase 4: Validación
- [ ] Backend health: `curl http://localhost:8080/actuator/health`
- [ ] Frontend carga: `http://localhost:4200`
- [ ] Login/registro funciona end-to-end
- [ ] WebSocket/WhatsApp funciona
- [ ] Persistencia DB tras `docker compose down/up`

### Fase 5: Limpieza y Merge
- [ ] Eliminar `backend/docker-compose.yml` antiguo
- [ ] Documentar en `README.md` principal
- [ ] Merge a `main` en ambos repos (o mono-repo) vía Pull Request

---

## 🚨 Norma de trabajo: ramas obligatorias

**Es obligatorio crear una rama dedicada para cada modificación.** Está prohibido commitear directamente sobre `main`.

Flujo correcto:

1. `git checkout -b <rama-descriptiva>` (ej. `docker-unification`, `fix/login-bug`, `feat/whatsapp-templates`)
2. Desarrollar y commitear en esa rama.
3. `git push origin <rama>`
4. Abrir un **Pull Request** hacia `main`.
5. Revisar el PR (cambios, tests, CI).
6. Hacer merge a `main` solo tras aprobación.

Razón: todo el historial reciente está en `main` sin ramas intermedias, lo que impide revisar cambios de forma aislada y aumenta el riesgo de romper la rama estable.

---

## Decisiones Pendientes (Confirmar)

1. **¿Mono-repo o dos repos?**
   - Actualmente: mono-repo `MailBoom/` con `backend/` y `frontend/` copiados, + repo separado `mailboom-frontend/`.
   - Opción A: Mantener mono-repo `MailBoom/` como fuente de verdad.
   - Opción B: Dos repos separados con `docker compose` y paths relativos.

2. **¿Puerto frontend en producción?**
   - Actual: 4200 (mapeado a 80 de nginx).
   - ¿O 80/443 directo con reverse proxy externo (Traefik/Nginx)?

3. **¿Variables de entorno en `.env` o secrets de Docker?**
   - Dev: `.env` local (gitignored).
   - Prod: Docker secrets / GitHub Actions secrets.

4. **¿Healthchecks?**
   - Backend: Spring Boot Actuator `/actuator/health`.
   - Frontend: nginx health o `curl -f http://localhost/`.

---

## Riesgos y Mitigación

| Riesgo | Mitigación |
|--------|------------|
| Frontend no compila en Docker | Test build local primero: `npm run build` |
| CORS entre frontend/backend | Nginx proxy elimina CORS (same-origin) |
| WebSocket no funciona | Configurar `proxy_http_version 1.1` + upgrade headers en nginx |
| Cambios en .env no recargados | `docker compose up --build --force-recreate` |
| Pérdida de datos DB | Volume `postgres-data` persiste; backup automático en CI/CD |
| Secreto commiteado por error | `.env` en `.gitignore`; revisar antes de `git add` |

---

## Próximos Pasos Inmediatos

1. **Revisar** este documento actualizado (estado: implementado, pendiente de revisión).
2. **Crear rama** `docker-unification` y commitear la reorganización + este documento.
3. **Abrir Pull Request** hacia `main` para revisión.
4. **Probar** `docker compose up --build` y validar checklist Fase 4.
5. **Iterar** hasta que todo funcione y hacer merge.

---

*Documento actualizado: 2026-12-11*
*Estado: IMPLEMENTADO — Pendiente de revisión y merge vía Pull Request*
