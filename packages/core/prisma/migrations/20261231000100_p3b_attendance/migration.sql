-- CreateTable
CREATE TABLE `attendance_scan` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `result` ENUM('accepted', 'refused') NOT NULL,
    `refusedReason` ENUM('code_unknown', 'code_expired', 'code_stopped', 'screen_unpaired', 'device_tied', 'device_shared', 'too_soon') NULL,
    `kind` ENUM('in', 'out') NULL,
    `at` DATETIME(3) NOT NULL,
    `method` ENUM('door_screen', 'printed_code') NULL,
    `doorScreenId` INTEGER NULL,
    `printedCodeId` INTEGER NULL,
    `deviceHash` CHAR(64) NULL,
    `userAgent` VARCHAR(200) NULL,
    `lateReason` VARCHAR(200) NULL,
    `requestId` VARCHAR(64) NOT NULL,

    INDEX `attendance_scan_employeeId_at_idx`(`employeeId`, `at`),
    INDEX `attendance_scan_at_result_idx`(`at`, `result`),
    INDEX `attendance_scan_deviceHash_at_idx`(`deviceHash`, `at`),
    UNIQUE INDEX `attendance_scan_employeeId_requestId_key`(`employeeId`, `requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_correction` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `day` DATE NOT NULL,
    `type` ENUM('add_in', 'add_out', 'change_time', 'void_scan', 'leave_paid', 'leave_unpaid', 'off_site', 'excused') NOT NULL,
    `scanId` INTEGER NULL,
    `newTime` DATETIME(3) NULL,
    `reasonCode` VARCHAR(30) NOT NULL,
    `note` VARCHAR(500) NOT NULL DEFAULT '',
    `status` ENUM('requested', 'approved', 'rejected') NOT NULL,
    `requestedById` VARCHAR(36) NULL,
    `decidedById` VARCHAR(36) NULL,
    `decidedAt` DATETIME(3) NULL,
    `rejectReason` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `attendance_correction_employeeId_day_idx`(`employeeId`, `day`),
    INDEX `attendance_correction_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `door_screen` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(60) NOT NULL,
    `place` VARCHAR(80) NOT NULL,
    `rotationSeconds` INTEGER NOT NULL DEFAULT 20,
    `cookieHash` CHAR(64) NULL,
    `pairingHash` CHAR(64) NULL,
    `pairingExpiresAt` DATETIME(3) NULL,
    `pairedAt` DATETIME(3) NULL,
    `lastSeenAt` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `door_screen_cookieHash_key`(`cookieHash`),
    UNIQUE INDEX `door_screen_pairingHash_key`(`pairingHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `printed_code` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `place` VARCHAR(80) NOT NULL,
    `version` INTEGER NOT NULL,
    `token` CHAR(32) NOT NULL,
    `validUntil` DATE NOT NULL,
    `stoppedAt` DATETIME(3) NULL,
    `stoppedById` VARCHAR(36) NULL,
    `stopReason` VARCHAR(300) NULL,
    `createdById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `printed_code_token_key`(`token`),
    UNIQUE INDEX `printed_code_place_version_key`(`place`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_device` (
    `userId` VARCHAR(36) NOT NULL,
    `deviceHash` CHAR(64) NOT NULL,
    `tiedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `phone_change_request` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` VARCHAR(36) NOT NULL,
    `deviceHash` CHAR(64) NOT NULL,
    `status` ENUM('pending', 'moved', 'declined') NOT NULL DEFAULT 'pending',
    `decidedById` VARCHAR(36) NULL,
    `decidedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `phone_change_request_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_holiday` (
    `day` DATE NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `createdById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cron_run` (
    `job` VARCHAR(40) NOT NULL,
    `day` DATE NOT NULL,
    `ranAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`job`, `day`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `attendance_scan` ADD CONSTRAINT `attendance_scan_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_scan` ADD CONSTRAINT `attendance_scan_doorScreenId_fkey` FOREIGN KEY (`doorScreenId`) REFERENCES `door_screen`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_scan` ADD CONSTRAINT `attendance_scan_printedCodeId_fkey` FOREIGN KEY (`printedCodeId`) REFERENCES `printed_code`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_correction` ADD CONSTRAINT `attendance_correction_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_correction` ADD CONSTRAINT `attendance_correction_scanId_fkey` FOREIGN KEY (`scanId`) REFERENCES `attendance_scan`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_correction` ADD CONSTRAINT `attendance_correction_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_correction` ADD CONSTRAINT `attendance_correction_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `door_screen` ADD CONSTRAINT `door_screen_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `printed_code` ADD CONSTRAINT `printed_code_stoppedById_fkey` FOREIGN KEY (`stoppedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `printed_code` ADD CONSTRAINT `printed_code_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_device` ADD CONSTRAINT `attendance_device_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `phone_change_request` ADD CONSTRAINT `phone_change_request_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `phone_change_request` ADD CONSTRAINT `phone_change_request_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_holiday` ADD CONSTRAINT `attendance_holiday_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

