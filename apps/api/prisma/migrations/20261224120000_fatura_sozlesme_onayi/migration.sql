-- Mesafeli satis: odeme oncesi sozlesme onayi faturaya yazilir (24.12.2026). Yalniz bos sutun ekler.
ALTER TABLE `invoices` ADD COLUMN `sozlesmeOnayAt` DATETIME(3) NULL,
    ADD COLUMN `sozlesmeSurumu` VARCHAR(191) NULL;
