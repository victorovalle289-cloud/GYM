# TITAN SPORT — Plataforma SaaS Multi-Gimnasio

Software comercial multi-gimnasio construido con **React + Vite**, **Node.js + Express** y **MySQL 8**, conservando la identidad visual oficial de TITAN SPORT (`assets/titan-sport-logo.webp`).

## Estructura del proyecto
- `backend/`: API REST, autenticación JWT + bcrypt, RBAC (4 roles), aislamiento por `gym_id`, cron de vencimientos (`America/Bogota`), WhatsApp Business Platform y migraciones MySQL 8.
- `frontend/`: Aplicación React + Vite responsive (computadores, Android, iPhone, tablets) con paneles para Superadministrador, Propietario, Empleado y Cliente.
- `titan-sport-inicio/`: Prototipo visual inicial conservado como referencia.

## Instalación paso a paso

### 1. Configurar Backend y Base de Datos MySQL 8
```bash
cd backend
cp .env.example .env
# Edita .env con tus credenciales de MySQL 8 y un JWT_SECRET seguro
npm install
npm run migrate
npm run setup-superadmin
npm run dev
```

### 2. Configurar Frontend
```bash
cd frontend
npm install
npm run dev
```

### 3. Ejecutar pruebas automatizadas
```bash
cd backend
npm test
```

### 4. Copias de seguridad MySQL
```bash
cd backend
npm run backup
```

## Publicación en Internet (Producción)
1. **Base de datos**: MySQL 8 gestionado (AWS RDS, DigitalOcean Managed MySQL o Railway) con TLS habilitado.
2. **Backend**: Desplegar `backend/` en Railway, Render, Fly.io o VPS con PM2 + Nginx y HTTPS. Configurar todas las variables de `.env`.
3. **Frontend**: Ejecutar `npm run build` en `frontend/` y publicar `frontend/dist/` en Vercel, Netlify o Cloudflare Pages apuntando `VITE_API_URL` a tu API HTTPS.
4. **WhatsApp Business Platform**: Configurar `WHATSAPP_PHONE_NUMBER_ID` y `WHATSAPP_ACCESS_TOKEN` en `.env` desde Meta for Developers.
