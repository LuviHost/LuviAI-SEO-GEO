-- LinkedIn elle hitap (30.11.2026): yonetici iki cinsiyetli adlarda Bey / Hanim secer. Bos = otomatik.
ALTER TABLE `linkedin_prospects` ADD COLUMN `hitap` VARCHAR(8) NULL;
