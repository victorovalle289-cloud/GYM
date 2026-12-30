# TITAN SPORT — Guía de Despliegue a Producción

Esta guía detalla la arquitectura recomendada y los pasos necesarios para llevar **TITAN SPORT** a producción de forma segura y estable para incorporar gimnasios reales.

---

## 1. Hosting recomendado para el Backend

El backend (`backend/`) es una API REST en **Node.js (v20 LTS o superior)** con **Express** y un cron job interno (`expirationJob.js` cada 15 minutos).

- **Opciones recomendadas**:
  - **VPS / Servidor dedicado** (DigitalOcean Droplet, Hetzner, AWS EC2, Railway, Render): ideal porque mantiene el proceso Node.js activo 24/7 para que `node-cron` ejecute `expirationJob.js` sin interrupciones.
  - **Requisitos mínimos iniciales**: 1 vCPU, 1–2 GB RAM, 25 GB SSD, Ubuntu 22.04/24.04 LTS.
  - **Gestor de procesos**: usar **PM2** (`pm2 start src/server.js --name titan-api`) para reinicio automático ante fallos y arranque con el sistema (`pm2 startup`).

---

## 2. Alojamiento del Frontend

El frontend (`frontend/`) es una SPA en **React + Vite** que genera archivos estáticos en `frontend/dist/`.

- **Opciones recomendadas**:
  - **Vercel**, **Netlify** o **Cloudflare Pages** (despliegue gratuito/económico con CDN global y HTTPS automático).
  - Alternativamente, servir `frontend/dist/` directamente desde **Nginx** en el mismo VPS del backend.
- **Variable de build**: configurar `VITE_API_URL=https://api.tudominio.com/api` antes de ejecutar `npm run build`.

---

## 3. Base de Datos

TITAN SPORT utiliza **MySQL 8.0+**.

- **Opciones recomendadas**:
  - **MySQL administrado** (DigitalOcean Managed MySQL, AWS RDS, PlanetScale/Aiven) para alta disponibilidad y backups automáticos.
  - O **MySQL 8.0** instalado en el VPS con acceso restringido únicamente a `127.0.0.1` (localhost).
- **Inicialización**:
  ```bash
  cd backend
  npm run migrate
  npm run setup-superadmin
  ```

---

## 4. Configuración de Dominio y HTTPS

1. Apuntar los registros DNS tipo **A** (o **CNAME**):
   - `tudominio.com` / `www.tudominio.com` → Frontend (Vercel/Netlify/Nginx).
   - `api.tudominio.com` → IP pública del servidor Backend.
2. En el servidor Backend, configurar **Nginx** como proxy inverso hacia `http://127.0.0.1:4000` (o el puerto configurado en `PORT`).

---

## 5. Activación de TLS (Certificados SSL/HTTPS)

- Si usas **Vercel / Netlify / Cloudflare Pages** para el frontend, TLS se activa automáticamente.
- En el VPS del backend con **Nginx**, instalar **Certbot (Let's Encrypt)**:
  ```bash
  sudo apt install certbot python3-certbot-nginx
  sudo certbot --nginx -d api.tudominio.com
  ```
- Certbot renovará automáticamente el certificado cada 90 días.
- Verificar que `FRONTEND_URL` en el backend use `https://tudominio.com` para que CORS permita únicamente el dominio oficial.

---

## 6. Variables de Entorno (`backend/.env`)

Configurar en el servidor de producción (nunca subir `.env` a Git):

```env
NODE_ENV=production
PORT=4000
FRONTEND_URL=https://tudominio.com

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=titan_prod_user
DB_PASSWORD=CONTRASENA_SEGURA_LARGA
DB_NAME=titan_sport_prod

JWT_SECRET=CLAVE_SECRETA_ALEATORIA_DE_64_CARACTERES
JWT_EXPIRES_IN=7d

TZ=America/Bogota
```

---

## 7. Copias de Seguridad (Backups)

- El proyecto incluye el script `npm run backup` (`backend/src/db/backup.js`).
- **Estrategia recomendada**:
  1. Programar un `cron` diario en el servidor (ej. 2:00 AM `America/Bogota`) con `mysqldump`:
     ```bash
     mysqldump -u titan_prod_user -p'...' titan_sport_prod | gzip > /backups/titan_$(date +%F).sql.gz
     ```
  2. Sincronizar los backups diarios a un almacenamiento externo (AWS S3, Backblaze B2 o Google Cloud Storage).
  3. Mantener retención mínima de **30 días**.

---

## 8. Recuperación ante Fallos (Disaster Recovery)

1. **Caída del proceso Node.js**: PM2 reinicia automáticamente el servicio. Revisar logs con `pm2 logs titan-api`.
2. **Corrupción o pérdida de base de datos**:
   - Detener el backend (`pm2 stop titan-api`).
   - Restaurar el último backup válido:
     ```bash
     gunzip < /backups/titan_YYYY-MM-DD.sql.gz | mysql -u titan_prod_user -p'...' titan_sport_prod
     ```
   - Iniciar el backend (`pm2 start titan-api`) y verificar `GET /api/health`.
3. **Fallo de servidor completo**: provisionar nuevo VPS, instalar Node.js 20 + MySQL 8 + Nginx, restaurar `.env` y el último backup de MySQL, y apuntar el DNS.
