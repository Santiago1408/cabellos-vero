ALTER TABLE branch ADD COLUMN color VARCHAR(7) NOT NULL DEFAULT '#2563eb';
ALTER TABLE branch ADD CONSTRAINT branch_color_valid CHECK (color IN ('#2563eb','#16a34a','#dc2626','#9333ea','#db2777','#ea580c','#ca8a04','#0d9488','#4f46e5','#475569'));
-- Los importes históricos se conservan; no se inventa una tarifa acordada para ellos.
ALTER TABLE branch_sale ADD COLUMN price_per_kg NUMERIC(14,2);
ALTER TABLE branch_sale ADD CONSTRAINT branch_kg_price_valid CHECK (price_per_kg IS NULL OR (price_per_kg > 0 AND amount = round(weight * price_per_kg / 1000, 2)));
