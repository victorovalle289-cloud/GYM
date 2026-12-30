-- Migración 002: Precios, suscripciones y métodos de pago personalizables para SaaS

CREATE TABLE IF NOT EXISTS saas_payment_methods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO saas_payment_methods (name, description, is_active) VALUES
('Efectivo', 'Pago en efectivo directo', 1),
('Transferencia bancaria', 'Transferencia entre cuentas bancarias', 1),
('Nequi', 'Pago vía Nequi', 1),
('Daviplata', 'Pago vía Daviplata', 1),
('Bancolombia', 'Transferencia o corresponsal Bancolombia', 1),
('Otros', 'Otros medios de pago acordados', 1);

ALTER TABLE gym_subscriptions
  MODIFY COLUMN saas_plan_id INT NULL,
  ADD COLUMN custom_plan_name VARCHAR(120) NOT NULL DEFAULT 'Plan personalizado' AFTER saas_plan_id,
  ADD COLUMN agreed_price_cop DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER custom_plan_name,
  ADD COLUMN duration_days INT NOT NULL DEFAULT 30 AFTER agreed_price_cop,
  ADD COLUMN description TEXT NULL AFTER duration_days,
  ADD COLUMN allowed_payment_method_id INT NULL AFTER description,
  ADD COLUMN payment_status ENUM('paid', 'pending', 'overdue') NOT NULL DEFAULT 'pending' AFTER status;

CREATE TABLE IF NOT EXISTS gym_subscription_payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  subscription_id INT NOT NULL,
  payment_method_id INT NOT NULL,
  amount_cop DECIMAL(12,2) NOT NULL,
  paid_at DATETIME NOT NULL,
  period_starts_at DATETIME NOT NULL,
  period_ends_at DATETIME NOT NULL,
  notes TEXT NULL,
  recorded_by_user_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_gsubpay_gym (gym_id, paid_at),
  CONSTRAINT fk_gsubpay_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_gsubpay_sub FOREIGN KEY (subscription_id) REFERENCES gym_subscriptions(id) ON DELETE CASCADE,
  CONSTRAINT fk_gsubpay_method FOREIGN KEY (payment_method_id) REFERENCES saas_payment_methods(id),
  CONSTRAINT fk_gsubpay_user FOREIGN KEY (recorded_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
