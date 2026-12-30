-- Migración 008: Solicitudes de pago de suscripciones SaaS (propietarios -> superadministrador)
CREATE TABLE IF NOT EXISTS saas_subscription_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  subscription_id INT NOT NULL,
  owner_user_id INT NOT NULL,
  saas_payment_method_id INT NOT NULL,
  payment_method_name VARCHAR(100) NOT NULL,
  amount_cop DECIMAL(12,2) NOT NULL,
  reference_note VARCHAR(255) NULL,
  receipt_image_data MEDIUMTEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(255) NULL,
  reviewed_by_user_id INT NULL,
  reviewed_at DATETIME NULL,
  approved_payment_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ssr_status (status, created_at),
  CONSTRAINT fk_ssr_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_ssr_sub FOREIGN KEY (subscription_id) REFERENCES gym_subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
