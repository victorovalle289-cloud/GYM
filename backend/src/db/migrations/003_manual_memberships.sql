-- Migración 003: Permitir mensualidades manuales sin plan predefinido obligatorio
ALTER TABLE memberships
  MODIFY COLUMN plan_id INT NULL;
