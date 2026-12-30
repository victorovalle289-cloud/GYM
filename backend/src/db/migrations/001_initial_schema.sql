-- TITAN SPORT SaaS Multi-Gimnasio - Esquema Inicial MySQL 8
-- Zona horaria recomendada: America/Bogota

CREATE TABLE IF NOT EXISTS saas_plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE, -- 'basic', 'professional', 'premium'
  name VARCHAR(100) NOT NULL,
  description TEXT,
  price_cop DECIMAL(12,2) NOT NULL DEFAULT 0,
  duration_days INT NOT NULL DEFAULT 30,
  max_clients INT NULL, -- NULL = ilimitado
  max_employees INT NULL,
  features_json JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gyms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uuid CHAR(36) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  nit_or_doc VARCHAR(50),
  phone VARCHAR(30),
  email VARCHAR(150),
  address VARCHAR(255),
  city VARCHAR(100) DEFAULT 'Bogotá',
  status ENUM('active', 'suspended', 'trial') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gym_subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  saas_plan_id INT NOT NULL,
  status ENUM('active', 'past_due', 'cancelled', 'expired') NOT NULL DEFAULT 'active',
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  amount_paid_cop DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment_reference VARCHAR(120),
  gateway_provider VARCHAR(50) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sub_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_plan FOREIGN KEY (saas_plan_id) REFERENCES saas_plans(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NULL, -- NULL únicamente para superadmin
  role ENUM('superadmin', 'owner', 'employee', 'client') NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(30),
  permissions_json JSON NULL, -- permisos granulares para empleados
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  user_id INT NULL, -- enlace opcional si el cliente tiene acceso al portal
  full_name VARCHAR(150) NOT NULL,
  document_number VARCHAR(40) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(150) NULL,
  birth_date DATE NULL,
  photo_url VARCHAR(500) NULL,
  address VARCHAR(255) NULL,
  notes TEXT NULL,
  registered_at DATETIME NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_client_doc_per_gym (gym_id, document_number),
  CONSTRAINT fk_client_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_client_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS membership_plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,
  duration_type ENUM('days', 'months') NOT NULL DEFAULT 'months',
  duration_value INT NOT NULL DEFAULT 1,
  price_cop DECIMAL(12,2) NOT NULL,
  benefits_json JSON NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_mplan_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS memberships (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  client_id INT NOT NULL,
  plan_id INT NOT NULL,
  plan_name_snapshot VARCHAR(120) NOT NULL,
  price_cop DECIMAL(12,2) NOT NULL,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  status ENUM('pending_payment', 'active', 'expiring_soon', 'expired', 'cancelled') NOT NULL DEFAULT 'pending_payment',
  created_by_user_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_membership_gym_status (gym_id, status),
  INDEX idx_membership_ends_at (ends_at),
  CONSTRAINT fk_mem_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_mem_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_mem_plan FOREIGN KEY (plan_id) REFERENCES membership_plans(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  client_id INT NOT NULL,
  membership_id INT NOT NULL,
  amount_cop DECIMAL(12,2) NOT NULL,
  payment_method ENUM('efectivo', 'transferencia', 'nequi', 'daviplata', 'tarjeta', 'otros') NOT NULL,
  status ENUM('paid', 'pending', 'voided') NOT NULL DEFAULT 'paid',
  paid_at DATETIME NOT NULL,
  recorded_by_user_id INT NOT NULL,
  receipt_code VARCHAR(60) NOT NULL UNIQUE,
  idempotency_key VARCHAR(100) NULL UNIQUE,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_payments_gym_date (gym_id, paid_at),
  CONSTRAINT fk_pay_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_pay_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_pay_mem FOREIGN KEY (membership_id) REFERENCES memberships(id) ON DELETE CASCADE,
  CONSTRAINT fk_pay_user FOREIGN KEY (recorded_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_settings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL UNIQUE,
  notify_7_days TINYINT(1) NOT NULL DEFAULT 1,
  notify_3_days TINYINT(1) NOT NULL DEFAULT 1,
  notify_1_day TINYINT(1) NOT NULL DEFAULT 1,
  notify_same_day TINYINT(1) NOT NULL DEFAULT 1,
  notify_after_expired TINYINT(1) NOT NULL DEFAULT 1,
  whatsapp_enabled TINYINT(1) NOT NULL DEFAULT 0,
  push_enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_nset_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  user_id INT NULL,
  client_id INT NULL,
  membership_id INT NULL,
  target_role ENUM('owner', 'employee', 'client', 'admin_all') NOT NULL DEFAULT 'admin_all',
  channel ENUM('in_app', 'push', 'whatsapp') NOT NULL DEFAULT 'in_app',
  event_type VARCHAR(60) NOT NULL,
  dedup_key VARCHAR(120) NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  delivery_status ENUM('pending', 'sent', 'failed', 'skipped_unconfigured') NOT NULL DEFAULT 'sent',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_gym_read (gym_id, is_read),
  CONSTRAINT fk_notif_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  gym_id INT NULL,
  endpoint TEXT NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NULL,
  user_id INT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(60) NULL,
  details_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_gym (gym_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Planes comerciales iniciales de TITAN SPORT
INSERT IGNORE INTO saas_plans (code, name, description, price_cop, duration_days, max_clients, max_employees, features_json) VALUES
('basic', 'Básico', 'Gestión de clientes, membresías, pagos y vencimientos.', 99000.00, 30, 150, 2, '{"reports": false, "employees": false, "notifications": false, "advanced_stats": false, "automations": false}'),
('professional', 'Profesional', 'Todo lo básico más reportes, empleados, notificaciones y estadísticas avanzadas.', 179000.00, 30, 600, 10, '{"reports": true, "employees": true, "notifications": true, "advanced_stats": true, "automations": false}'),
('premium', 'Premium', 'Todas las funciones, automatizaciones y capacidad ilimitada.', 299000.00, 30, NULL, NULL, '{"reports": true, "employees": true, "notifications": true, "advanced_stats": true, "automations": true}');
