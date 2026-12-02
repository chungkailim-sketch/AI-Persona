-- AlterTable
ALTER TABLE "Debate" ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "roundtableId" TEXT,
ADD COLUMN     "selection" JSONB;

-- AlterTable
ALTER TABLE "Roundtable" ADD COLUMN     "evidence" JSONB,
ADD COLUMN     "hypothesis" TEXT,
ADD COLUMN     "promptVersion" TEXT;

-- AlterTable
ALTER TABLE "RoundtableAnswer" ADD COLUMN     "argument" TEXT,
ADD COLUMN     "confidence" DOUBLE PRECISION,
ADD COLUMN     "evidenceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "stance" TEXT;

-- CreateIndex
CREATE INDEX "Debate_roundtableId_idx" ON "Debate"("roundtableId");

-- AddForeignKey
ALTER TABLE "Debate" ADD CONSTRAINT "Debate_roundtableId_fkey" FOREIGN KEY ("roundtableId") REFERENCES "Roundtable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
