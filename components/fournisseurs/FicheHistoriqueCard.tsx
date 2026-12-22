'use client';

import { format } from 'date-fns';
import { FileText, PenLine, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { libelleChampFicheFournisseur, libelleSourceFicheFournisseur } from '@/lib/ficheFournisseurHistorique';

export interface FicheHistoriqueEntree {
  id: string;
  champ: string;
  ancienneValeur: string | null;
  nouvelleValeur: string | null;
  source: string;
  reference: string | null;
  auteurEmail: string | null;
  auteurNom: string | null;
  createdAt: string;
}

interface Props {
  prestataire: {
    ifu?: string | null;
    contact: string;
    email: string | null;
    adresse: string;
    domaineActivite: string;
  };
  historique: FicheHistoriqueEntree[];
}

const IconeSource = ({ source }: { source: string }) =>
  source === 'FACTURE' ? <FileText className="h-3.5 w-3.5 text-indigo-600" /> : source === 'CREATION' ? <Sparkles className="h-3.5 w-3.5 text-emerald-600" /> : <PenLine className="h-3.5 w-3.5 text-slate-500" />;

/** Coordonnées de la fiche (IFU, téléphone, e-mail, adresse) et historique de ses modifications. */
export function FicheHistoriqueCard({ prestataire, historique }: Props) {
  const ligne = (libelle: string, v: string | null | undefined) => (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{libelle}</p>
      <p className="truncate font-medium">{v?.trim() ? v : <span className="font-normal text-muted-foreground">—</span>}</p>
    </div>
  );
  return (
    <div className="rounded-md border bg-white mb-8">
      <div className="grid grid-cols-2 gap-3 border-b px-4 py-3 text-sm md:grid-cols-5">
        {ligne('IFU', prestataire.ifu)}
        {ligne('Téléphone', prestataire.contact)}
        {ligne('E-mail', prestataire.email)}
        {ligne('Adresse', prestataire.adresse)}
        {ligne("Domaine d'activité", prestataire.domaineActivite)}
      </div>
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <h3 className="font-medium text-sm">Historique de la fiche</h3>
        {historique.length > 0 && <Badge variant="secondary" className="text-xs font-normal">{historique.length}</Badge>}
      </div>
      <div className="max-h-64 overflow-y-auto p-4 text-sm" data-historique-fiche>
        {historique.length === 0 ? (
          <p className="text-muted-foreground">Aucune modification enregistrée depuis la mise en place du suivi.</p>
        ) : (
          <ul className="space-y-2.5">
            {historique.map((h) => (
              <li key={h.id} className="flex gap-2">
                <span className="mt-0.5 shrink-0"><IconeSource source={h.source} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0">
                      {h.champ === 'creation' ? (
                        <span className="font-medium">Fiche créée</span>
                      ) : (
                        <>
                          <span className="font-medium">{libelleChampFicheFournisseur(h.champ)}</span> :{' '}
                          <span className="text-muted-foreground line-through">{h.ancienneValeur ?? 'vide'}</span> → <span>{h.nouvelleValeur ?? 'vide'}</span>
                        </>
                      )}
                    </p>
                    <span className="shrink-0 text-xs text-muted-foreground">{format(new Date(h.createdAt), 'dd/MM/yyyy HH:mm')}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {libelleSourceFicheFournisseur(h.source)}
                    {h.reference ? ` ${h.reference}` : ''} · par {h.auteurNom ?? h.auteurEmail ?? 'Système'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
