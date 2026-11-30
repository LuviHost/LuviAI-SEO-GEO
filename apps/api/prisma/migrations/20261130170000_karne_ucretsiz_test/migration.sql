-- Ucretsiz testten karne (30.11.2026): yeni olcum yok, kayitli test cevaplarindan cizilir.
ALTER TABLE `prospect_karneler` ADD COLUMN `ucretsizTestId` VARCHAR(191) NULL;
CREATE UNIQUE INDEX `prospect_karneler_ucretsizTestId_key` ON `prospect_karneler`(`ucretsizTestId`);
