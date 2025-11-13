-- AlterTable
ALTER TABLE "public"."File" ADD COLUMN     "cloudId" VARCHAR(255),
ADD COLUMN     "cloudUrl" VARCHAR(255),
ALTER COLUMN "storedName" DROP NOT NULL;
