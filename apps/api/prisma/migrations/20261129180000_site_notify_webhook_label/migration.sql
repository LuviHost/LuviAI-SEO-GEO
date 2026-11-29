-- "Slack'e ekle" ile kurulan bildirim baglantisinin kanal / calisma alani adi (panel gosterir)
ALTER TABLE `sites` ADD COLUMN `notifyWebhookLabel` VARCHAR(200) NULL;
