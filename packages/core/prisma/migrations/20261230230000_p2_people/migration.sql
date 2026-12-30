-- AlterTable
ALTER TABLE `role` ADD COLUMN `key` VARCHAR(32) NULL;

-- CreateTable
CREATE TABLE `department` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(80) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `deactivatedById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `department_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` VARCHAR(36) NOT NULL,
    `staffId` VARCHAR(30) NOT NULL,
    `jobTitle` VARCHAR(120) NOT NULL DEFAULT '',
    `departmentId` INTEGER NULL,
    `phone` VARCHAR(32) NULL,
    `supervisorId` INTEGER NULL,
    `startDate` DATE NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `endedAt` DATETIME(3) NULL,
    `endedById` VARCHAR(36) NULL,
    `endReason` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `employee_userId_key`(`userId`),
    UNIQUE INDEX `employee_staffId_key`(`staffId`),
    INDEX `employee_supervisorId_idx`(`supervisorId`),
    INDEX `employee_departmentId_idx`(`departmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `personal_profile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` VARCHAR(36) NOT NULL,
    `photoKey` VARCHAR(80) NULL,
    `photoUpdatedAt` DATETIME(3) NULL,
    `dateOfBirth` DATE NULL,
    `showBirthday` BOOLEAN NOT NULL DEFAULT true,
    `bio` VARCHAR(280) NOT NULL DEFAULT '',
    `personalPhone` VARCHAR(32) NULL,
    `address` VARCHAR(200) NOT NULL DEFAULT '',
    `emergencyName` VARCHAR(120) NULL,
    `emergencyRelationship` VARCHAR(60) NULL,
    `emergencyPhone` VARCHAR(32) NULL,
    `linkedinUrl` VARCHAR(200) NULL,
    `xUrl` VARCHAR(200) NULL,
    `facebookUrl` VARCHAR(200) NULL,
    `websiteUrl` VARCHAR(200) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `personal_profile_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `audit_entry_targetType_targetId_idx` ON `audit_entry`(`targetType`, `targetId`);

-- CreateIndex
CREATE UNIQUE INDEX `role_key_key` ON `role`(`key`);

-- AddForeignKey
ALTER TABLE `department` ADD CONSTRAINT `department_deactivatedById_fkey` FOREIGN KEY (`deactivatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee` ADD CONSTRAINT `employee_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee` ADD CONSTRAINT `employee_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee` ADD CONSTRAINT `employee_supervisorId_fkey` FOREIGN KEY (`supervisorId`) REFERENCES `employee`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee` ADD CONSTRAINT `employee_endedById_fkey` FOREIGN KEY (`endedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `personal_profile` ADD CONSTRAINT `personal_profile_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

