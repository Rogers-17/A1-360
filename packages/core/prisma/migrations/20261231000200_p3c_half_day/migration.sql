-- AlterTable
ALTER TABLE `attendance_correction` MODIFY `type` ENUM('add_in', 'add_out', 'change_time', 'void_scan', 'half_day', 'leave_paid', 'leave_unpaid', 'off_site', 'excused') NOT NULL;

