-- AlterTable
ALTER TABLE `audit_entry` ADD COLUMN `details` JSON NULL;

-- CreateTable
CREATE TABLE `company_detail` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `legalName` VARCHAR(120) NOT NULL,
    `shortName` VARCHAR(60) NULL,
    `address` VARCHAR(500) NULL,
    `phone` VARCHAR(40) NULL,
    `email` VARCHAR(191) NULL,
    `taxNumber` VARCHAR(60) NULL,
    `registrationNumber` VARCHAR(60) NULL,
    `updatedById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `policy_setting` (
    `key` VARCHAR(60) NOT NULL,
    `value` VARCHAR(120) NULL,
    `isDraft` BOOLEAN NOT NULL DEFAULT false,
    `updatedById` VARCHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_type` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `deactivatedById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `service_type_code_key`(`code`),
    INDEX `service_type_position_idx`(`position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assessment_question` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `serviceTypeId` INTEGER NOT NULL,
    `text` VARCHAR(300) NOT NULL,
    `helpText` VARCHAR(300) NULL,
    `answerType` ENUM('TEXT', 'LONG_TEXT', 'NUMBER', 'BOOLEAN', 'CHOICE') NOT NULL DEFAULT 'TEXT',
    `respondent` ENUM('TECHNICIAN', 'CLIENT') NOT NULL DEFAULT 'TECHNICIAN',
    `choices` JSON NOT NULL,
    `isRequired` BOOLEAN NOT NULL DEFAULT true,
    `position` INTEGER NOT NULL DEFAULT 0,
    `retiredAt` DATETIME(3) NULL,
    `retiredById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `assessment_question_serviceTypeId_position_idx`(`serviceTypeId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `status_option` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` ENUM('TICKET', 'PROJECT') NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `label` VARCHAR(60) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `isTerminal` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `deactivatedById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `status_option_kind_code_key`(`kind`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `number_sequence` (
    `key` VARCHAR(30) NOT NULL,
    `label` VARCHAR(60) NOT NULL,
    `prefix` VARCHAR(6) NOT NULL,
    `includeYear` BOOLEAN NOT NULL DEFAULT false,
    `digits` TINYINT NOT NULL DEFAULT 4,
    `lastNumber` INTEGER NOT NULL DEFAULT 0,
    `periodYear` INTEGER NULL,
    `resetsYearly` BOOLEAN NOT NULL DEFAULT false,
    `updatedById` VARCHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `number_sequence_prefix_key`(`prefix`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `company_detail` ADD CONSTRAINT `company_detail_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `policy_setting` ADD CONSTRAINT `policy_setting_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_type` ADD CONSTRAINT `service_type_deactivatedById_fkey` FOREIGN KEY (`deactivatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessment_question` ADD CONSTRAINT `assessment_question_serviceTypeId_fkey` FOREIGN KEY (`serviceTypeId`) REFERENCES `service_type`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assessment_question` ADD CONSTRAINT `assessment_question_retiredById_fkey` FOREIGN KEY (`retiredById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `status_option` ADD CONSTRAINT `status_option_deactivatedById_fkey` FOREIGN KEY (`deactivatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `number_sequence` ADD CONSTRAINT `number_sequence_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
