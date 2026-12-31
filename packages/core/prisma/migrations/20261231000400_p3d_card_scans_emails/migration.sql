-- AlterTable
ALTER TABLE `attendance_scan` MODIFY `refusedReason` ENUM('code_unknown', 'code_expired', 'code_stopped', 'screen_unpaired', 'device_tied', 'device_shared', 'too_soon', 'card_old', 'card_inactive') NULL,
    MODIFY `method` ENUM('door_screen', 'printed_code', 'staff_card') NULL;

-- AlterTable
ALTER TABLE `door_screen` ADD COLUMN `camera` ENUM('front', 'back') NOT NULL DEFAULT 'front',
    ADD COLUMN `mode` ENUM('door_code', 'staff_cards', 'both') NOT NULL DEFAULT 'door_code';

-- CreateTable
CREATE TABLE `attendance_email` (
    `kind` ENUM('check_in', 'absence') NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `subject` VARCHAR(150) NOT NULL,
    `body` TEXT NOT NULL,
    `sentCount` INTEGER NOT NULL DEFAULT 0,
    `failedCount` INTEGER NOT NULL DEFAULT 0,
    `lastFailedAt` DATETIME(3) NULL,
    `updatedById` VARCHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `attendance_email` ADD CONSTRAINT `attendance_email_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

