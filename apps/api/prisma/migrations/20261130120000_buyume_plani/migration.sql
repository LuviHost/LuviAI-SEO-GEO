-- Buyume plani (30.11.2026, sahip: orta paket, orta seviye modeller). Baslangic ile Profesyonel
-- arasi; billing/plans.ts 'growth'. Yeni deger SONA eklenir: mevcut satirlar ve varsayilan
-- ('TRIAL') degismez, tablo yeniden yazilmaz (MySQL ENUM'a sondan ekleme yalniz tanimi degistirir).
ALTER TABLE `users` MODIFY `plan` ENUM('TRIAL', 'STARTER', 'PRO', 'AGENCY', 'ENTERPRISE', 'PARTNER', 'GROWTH') NOT NULL DEFAULT 'TRIAL';
