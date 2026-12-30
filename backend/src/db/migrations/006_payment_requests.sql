-- Migración 006: Solicitudes de pago y validación de comprobantes
CREATE TABLE IF NOT EXISTS payment_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  client_id INT NOT NULL,
  gym_payment_method_id INT NULL,
  payment_method_name VARCHAR(100) NOT NULL,
  amount_cop DECIMAL(12,2) NOT NULL,
  duration_days INT NOT NULL DEFAULT 30,
  reference_note VARCHAR(255) NULL,
  receipt_image_data MEDIUMTEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(255) NULL,
  reviewed_by_user_id INT NULL,
  reviewed_at DATETIME NULL,
  approved_payment_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pr_gym_status (gym_id, status),
  CONSTRAINT fk_pr_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE,
  CONSTRAINT fk_pr_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
