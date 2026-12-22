-- CRM : preuves des échanges (WhatsApp ou appel lancé depuis l'application, captures jointes).

-- WhatsApp ou appel lancé depuis l'application : qui, quand, vers quel numéro.
CREATE TABLE "OuvertureContact" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT,
    "activiteId" TEXT,
    "userId" TEXT,
    "canal" "TypeActivite" NOT NULL,
    "numero" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OuvertureContact_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OuvertureContact_clientId_createdAt_idx" ON "OuvertureContact"("clientId", "createdAt");
CREATE INDEX "OuvertureContact_userId_createdAt_idx" ON "OuvertureContact"("userId", "createdAt");
CREATE INDEX "OuvertureContact_activiteId_idx" ON "OuvertureContact"("activiteId");
ALTER TABLE "OuvertureContact" ADD CONSTRAINT "OuvertureContact_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OuvertureContact" ADD CONSTRAINT "OuvertureContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "ContactClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OuvertureContact" ADD CONSTRAINT "OuvertureContact_activiteId_fkey" FOREIGN KEY ("activiteId") REFERENCES "ActiviteCommerciale"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OuvertureContact" ADD CONSTRAINT "OuvertureContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Captures d'écran ou photos jointes à une activité faite.
CREATE TABLE "PreuveActivite" (
    "id" TEXT NOT NULL,
    "activiteId" TEXT NOT NULL,
    "chemin" TEXT NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "typeFichier" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "auteurId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PreuveActivite_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PreuveActivite_activiteId_idx" ON "PreuveActivite"("activiteId");
ALTER TABLE "PreuveActivite" ADD CONSTRAINT "PreuveActivite_activiteId_fkey" FOREIGN KEY ("activiteId") REFERENCES "ActiviteCommerciale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PreuveActivite" ADD CONSTRAINT "PreuveActivite_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
