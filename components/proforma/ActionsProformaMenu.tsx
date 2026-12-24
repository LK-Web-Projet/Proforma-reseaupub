'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next-nprogress-bar';
import { CheckCircle, Eye, Megaphone, MoreHorizontal, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDroits } from '@/components/DroitsProvider';
import { CampagneProformaDialog, type ProformaPourCampagne } from '@/components/proforma/CampagneProformaDialog';
import { enregistrerCampagneProforma } from '@/components/proforma/NomCampagne';
import type { CampagneDeProforma } from '@/lib/campagneProforma';
import { verrouProforma } from '@/lib/proformaVerrou';

/** Statuts depuis lesquels une proforma peut être validée depuis la liste. */
const STATUTS_VALIDABLES = ['Brouillon', 'Envoyer'];

export interface ProformaPourActions extends ProformaPourCampagne {
  statut: string;
  documents?: { type: string }[];
}

/** Ce qui change sur la ligne après validation ou correction du nom de campagne. */
export type MajProformaListe = CampagneDeProforma & {
  statut?: string;
  dateValidation?: string | null;
  /** Envoi des campagnes à CampTrack fait avec la validation. */
  envoiCamptrack?: { message: string; enAttente: number; refusees: number };
};

/** Statuts où le nom de campagne se donne ou se corrige depuis la liste (proforma déjà validée). */
const STATUTS_CAMPAGNE = ['Valider', 'Payer', 'Solde'];

/**
 * Pourquoi la proforma ne se modifie plus (mêmes règles que le bouton « Modifier » de la fiche), ou
 * null si elle est modifiable.
 */
export function raisonNonModifiable(f: ProformaPourActions, peut: (cle: string) => boolean): string | null {
  if (!['proforma.modifier', 'proforma.changerStatut', 'proforma.valider', 'proforma.annuler'].some(peut)) return 'droit manquant';
  if (!verrouProforma(f)) return null;
  if (['Payer', 'Solde'].includes(f.statut)) return 'paiement reçu';
  return f.statut === 'Annuler' || f.statut === 'Archiver' ? 'annulée ou archivée' : 'bon ou facture joint';
}

/**
 * Menu « … » d'une ligne de la liste des proformas : ouvrir, valider (droit « Valider » ; fenêtre
 * obligatoire du nom de campagne), donner ou corriger le nom de campagne, modifier (ouvre la fiche
 * directement en mode modification). Le serveur refait tous les contrôles.
 */
export function ActionsProformaMenu({
  facture,
  onMaj,
}: {
  facture: ProformaPourActions;
  onMaj: (id: string, maj: MajProformaListe) => void;
}) {
  const { peut } = useDroits();
  const router = useRouter();
  const [fenetre, setFenetre] = useState<'VALIDATION' | 'CORRECTION' | null>(null);

  const validable = peut('proforma.valider') && STATUTS_VALIDABLES.includes(facture.statut);
  const campagneModifiable =
    (peut('proforma.valider') || peut('proforma.modifier')) && STATUTS_CAMPAGNE.includes(facture.statut);
  const raisonModif = raisonNonModifiable(facture, peut);

  const confirmer = async (saisie: { nomCampagne: string; servicesCampagneIds: string[] }) => {
    const validation = fenetre === 'VALIDATION';
    const maj = await enregistrerCampagneProforma<MajProformaListe>(facture.id, saisie, validation ? { statut: 'Valider' } : {});
    toast.success(validation ? `Proforma ${facture.numero} validée.` : `Nom de campagne enregistré pour ${facture.numero}.`);
    if (maj.envoiCamptrack?.message) {
      (maj.envoiCamptrack.enAttente || maj.envoiCamptrack.refusees ? toast.warning : toast.success)(maj.envoiCamptrack.message);
    }
    setFenetre(null);
    onMaj(facture.id, {
      nomCampagne: maj.nomCampagne,
      servicesCampagne: maj.servicesCampagne,
      ...(validation ? { statut: maj.statut, dateValidation: maj.dateValidation } : {}),
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions sur la proforma ${facture.numero}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="text-xs text-muted-foreground truncate">{facture.numero}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href={`/facture/${facture.id}`}>
              <Eye className="h-4 w-4" /> Ouvrir la proforma
            </Link>
          </DropdownMenuItem>
          {validable && (
            <DropdownMenuItem onSelect={() => setFenetre('VALIDATION')}>
              <CheckCircle className="h-4 w-4 text-green-600" /> Valider la proforma
            </DropdownMenuItem>
          )}
          {campagneModifiable && (
            <DropdownMenuItem onSelect={() => setFenetre('CORRECTION')}>
              <Megaphone className="h-4 w-4 text-fuchsia-600" />
              {facture.nomCampagne ? 'Corriger le nom de campagne' : 'Ajouter le nom de campagne'}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={!!raisonModif} onSelect={() => router.push(`/facture/${facture.id}?modifier=1`)}>
            <Pencil className="h-4 w-4" /> Modifier
            {raisonModif && <span className="ml-auto pl-2 text-[10px] text-muted-foreground">{raisonModif}</span>}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CampagneProformaDialog
        open={fenetre !== null}
        onOpenChange={(o) => !o && setFenetre(null)}
        proforma={facture}
        mode={fenetre ?? 'VALIDATION'}
        onConfirmer={confirmer}
      />
    </>
  );
}
