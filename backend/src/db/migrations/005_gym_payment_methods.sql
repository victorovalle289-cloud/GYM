-- Migración 005: Métodos de pago configurables por gimnasio (con QR e instrucciones)
CREATE TABLE IF NOT EXISTS gym_payment_methods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  gym_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  method_type ENUM('banco', 'billetera', 'otro') NOT NULL DEFAULT 'billetera',
  holder_name VARCHAR(150) NULL,
  account_or_phone VARCHAR(80) NULL,
  account_type VARCHAR(60) NULL,
  bank_or_entity VARCHAR(100) NULL,
  qr_image_data MEDIUMTEXT NULL,
  instructions TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_gpm_gym_active (gym_id, is_active),
  CONSTRAINT fk_gpm_gym FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
