-- AlterTable
ALTER TABLE "User" ADD COLUMN     "derniereConnexion" TIMESTAMP(3),
ADD COLUMN     "doitChangerMotDePasse" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "motDePasseHash" TEXT,
ADD COLUMN     "sessionSansExpiration" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SessionUtilisateur" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "derniereActivite" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "ip" TEXT,
    "appareil" TEXT,

    CONSTRAINT "SessionUtilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SessionUtilisateur_userId_idx" ON "SessionUtilisateur"("userId");

-- CreateIndex
CREATE INDEX "SessionUtilisateur_expireLe_idx" ON "SessionUtilisateur"("expireLe");

-- AddForeignKey
ALTER TABLE "SessionUtilisateur" ADD CONSTRAINT "SessionUtilisateur_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

