ALTER TABLE "Book" ADD COLUMN "titleRu" TEXT, ADD COLUMN "titleEn" TEXT,
  ADD COLUMN "descriptionRu" TEXT, ADD COLUMN "descriptionEn" TEXT,
  ADD COLUMN "editionTitle" TEXT, ADD COLUMN "editionUrl" TEXT,
  ADD COLUMN "firstPublishedYear" INTEGER;

ALTER TABLE "Waitlist" ADD COLUMN "branchId" TEXT;
ALTER TABLE "Waitlist" ADD CONSTRAINT "Waitlist_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Notification" ADD COLUMN "kind" TEXT, ADD COLUMN "reference" TEXT;
