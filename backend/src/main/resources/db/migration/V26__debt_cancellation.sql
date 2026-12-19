-- Las deudas anuladas se conservan para auditoría y dejan de formar parte de los saldos.
ALTER TABLE cash_debt ADD COLUMN voided_at TIMESTAMPTZ;
