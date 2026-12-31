-- AlterTable
ALTER TABLE `attendance_correction` ADD COLUMN `replacesId` INTEGER NULL;

-- AddForeignKey
ALTER TABLE `attendance_correction` ADD CONSTRAINT `attendance_correction_replacesId_fkey` FOREIGN KEY (`replacesId`) REFERENCES `attendance_correction`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

