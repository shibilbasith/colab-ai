-- AlterTable
ALTER TABLE `Board` ADD COLUMN `publicToken` VARCHAR(32) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `Board_publicToken_key` ON `Board`(`publicToken`);
