-- Migración 004: Seguimiento de actividad e inactividad de cuentas
ALTER TABLE users
  ADD COLUMN last_activity_at DATETIME NULL AFTER last_login_at,
  ADD COLUMN account_status ENUM('active', 'deactivated', 'deleted') NOT NULL DEFAULT 'active' AFTER is_active;
