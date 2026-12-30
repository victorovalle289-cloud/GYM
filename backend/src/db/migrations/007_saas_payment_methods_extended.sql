-- Migración 007: Categorías, logos, QR, orden y pasarela en saas_payment_methods
ALTER TABLE saas_payment_methods
  ADD COLUMN category ENUM('billetera', 'banco', 'transferencia', 'qr', 'pse', 'breb', 'tarjeta', 'efectivo', 'personalizado') NOT NULL DEFAULT 'personalizado' AFTER name,
  ADD COLUMN logo_url MEDIUMTEXT NULL AFTER category,
  ADD COLUMN qr_image_data MEDIUMTEXT NULL AFTER logo_url,
  ADD COLUMN holder_name VARCHAR(150) NULL AFTER qr_image_data,
  ADD COLUMN account_number VARCHAR(100) NULL AFTER holder_name,
  ADD COLUMN instructions TEXT NULL AFTER account_number,
  ADD COLUMN sort_order INT NOT NULL DEFAULT 0 AFTER instructions,
  ADD COLUMN requires_gateway TINYINT(1) NOT NULL DEFAULT 0 AFTER sort_order;
