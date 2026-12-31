-- AlterTable
ALTER TABLE `employee` ADD COLUMN `contractEndsOn` DATE NULL,
    ADD COLUMN `contractType` ENUM('permanent', 'fixed_term', 'probation', 'casual', 'intern', 'consultant') NOT NULL DEFAULT 'permanent',
    ADD COLUMN `hrNotes` VARCHAR(1000) NOT NULL DEFAULT '',
    ADD COLUMN `probationEndsOn` DATE NULL,
    ADD COLUMN `qualification` VARCHAR(200) NOT NULL DEFAULT '',
    ADD COLUMN `workExperience` VARCHAR(500) NOT NULL DEFAULT '',
    ADD COLUMN `workLocation` VARCHAR(80) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE `personal_profile` ADD COLUMN `fatherName` VARCHAR(120) NULL,
    ADD COLUMN `gender` ENUM('female', 'male') NULL,
    ADD COLUMN `maritalStatus` ENUM('single', 'married', 'divorced', 'widowed') NULL,
    ADD COLUMN `motherName` VARCHAR(120) NULL,
    ADD COLUMN `permanentAddress` VARCHAR(200) NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE `employee_pay` (
    `employeeId` INTEGER NOT NULL,
    `bankName` VARCHAR(80) NOT NULL DEFAULT '',
    `bankBranch` VARCHAR(80) NOT NULL DEFAULT '',
    `accountName` VARCHAR(120) NOT NULL DEFAULT '',
    `accountNumber` VARCHAR(40) NOT NULL DEFAULT '',
    `payGrade` VARCHAR(40) NOT NULL DEFAULT '',
    `basicSalary` DECIMAL(12, 2) NULL,
    `salaryCurrency` ENUM('USD', 'LRD') NOT NULL DEFAULT 'USD',
    `socialSecurityNo` VARCHAR(40) NOT NULL DEFAULT '',
    `taxId` VARCHAR(40) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`employeeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee_document` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `type` ENUM('cv', 'id_document', 'contract', 'appointment_letter', 'certificate', 'resignation_letter', 'other') NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `fileKey` VARCHAR(80) NOT NULL,
    `mimeType` VARCHAR(40) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `uploadedById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `employee_document_fileKey_key`(`fileKey`),
    INDEX `employee_document_employeeId_idx`(`employeeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `employee_pay` ADD CONSTRAINT `employee_pay_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_document` ADD CONSTRAINT `employee_document_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_document` ADD CONSTRAINT `employee_document_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

