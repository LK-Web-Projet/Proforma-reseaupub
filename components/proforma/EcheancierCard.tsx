'use client';

import { useState } from 'react';
import { CalendarCheck, CalendarClock, Edit3, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EcheancierEditeur } from '@/components/proforma/EcheancierEditeur';
import { calculerEcheancier, libelleEcheance, STATUTS_TRANCHE, type Echeance } from '@/lib/echeancier';
import { libelleJour } from '@/lib/validiteProforma';
import { jourBenin } from '@/lib/cloturePeriode';
import { cn } from '@/lib/utils';

interface ProformaEcheancier {
  totalTTC: number;
  resteAPayer: number;
  statut: string;
  devise: string;
  dateValidation?: string | null;
  dateFinPrestation?: string | null;
}

/**
 * Échéancier de la fiche proforma. Lecture : tranches avec montant, échéance, part payée et état (en
 * retard en rouge), et la date de fin de prestation (saisie à tout moment). Modification : l'éditeur.
 */
export function EcheancierCard({
  proforma,
  echeancier,
  edition,
  echeancierSaisi,
  onEcheancierSaisi,
  totalEdition,
  peutSaisirFin,
  onFinPrestation,
}: {
  proforma: ProformaEcheancier;
  echeancier: Echeance[];
  edition: boolean;
  echeancierSaisi: Echeance[];
  onEcheancierSaisi: (e: Echeance[]) => void;
  totalEdition: number;
  peutSaisirFin: boolean;
  onFinPrestation: (jour: string | null) => Promise<void>;
}) {
  const [saisieFin, setSaisieFin] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const tranches = calculerEcheancier(echeancier, proforma);
  const n = (x: number) => Math.round(x).toLocaleString('fr-FR');
  const dependFin = echeancier.some((t) => t.type === 'FIN_PRESTATION');
  const annulee = proforma.statut === 'Annuler' || proforma.statut === 'Archiver';

  const enregistrerFin = async (jour: string | null) => {
    setEnvoi(true);
    try {
      await onFinPrestation(jour);
      setSaisieFin(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Card className="border-none shadow-md">
      <CardHeader className="border-b pb-3">
        <CardTitle className="flex items-center gap-2 text-xs font-bold uppercase text-slate-500">
          <CalendarClock className="h-4 w-4 text-primary" /> Échéancier de paiement
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        {edition ? (
          <EcheancierEditeur value={echeancierSaisi} onChange={onEcheancierSaisi} totalTTC={totalEdition} devise={proforma.devise} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase text-muted-foreground">
                  <th className="py-1.5 pr-2 font-semibold">Tranche</th>
                  <th className="py-1.5 pr-2 font-semibold">Échéance</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Montant</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Reste</th>
                  <th className="py-1.5 text-right font-semibold">État</th>
                </tr>
              </thead>
              <tbody>
                {tranches.map((t, i) => (
                  <tr key={i} className={cn('border-b last:border-0', t.statut === 'EN_RETARD' && 'bg-red-50/60')}>
                    <td className="py-2 pr-2 font-medium">
                      {t.libelle} <span className="text-xs font-normal text-muted-foreground">({Math.round(t.pourcentage * 100) / 100} %)</span>
                    </td>
                    <td className="py-2 pr-2 text-xs">
                      {libelleEcheance(t)}
                      {t.date && t.type !== 'DATE_FIXE' && <span className="block text-muted-foreground">le {libelleJour(t.date)}</span>}
                      {t.statut === 'EN_RETARD' && <span className="block font-semibold text-red-600">{t.joursRetard} j de retard</span>}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{n(t.montant)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{t.reste > 0 ? n(t.reste) : '—'}</td>
                    <td className="py-2 text-right">
                      <Badge className={cn('border-transparent text-[10px]', annulee && t.statut !== 'PAYEE' ? 'bg-slate-100 text-slate-500' : STATUTS_TRANCHE[t.statut].couleur)}>
                        {annulee && t.statut !== 'PAYEE' ? '—' : STATUTS_TRANCHE[t.statut].label}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-right text-[11px] text-muted-foreground">Montants en {proforma.devise} TTC</p>
          </div>
        )}

        {(dependFin || proforma.dateFinPrestation) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-slate-50 p-2.5 text-xs">
            <CalendarCheck className="h-4 w-4 text-teal-600" />
            <span className="font-semibold">Fin de prestation :</span>
            {saisieFin !== null ? (
              <>
                <Input type="date" aria-label="Date de fin de prestation" className="h-7 w-36 text-xs" value={saisieFin} onChange={(e) => setSaisieFin(e.target.value)} />
                <Button size="sm" className="h-7 text-xs" onClick={() => enregistrerFin(saisieFin || null)} loading={envoi} disabled={envoi}>
                  <Save className="mr-1 h-3.5 w-3.5" /> Enregistrer
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSaisieFin(null)} disabled={envoi}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : (
              <>
                <span>{proforma.dateFinPrestation ? libelleJour(proforma.dateFinPrestation) : <em className="text-amber-700">pas encore saisie (les tranches « fin de prestation » n&apos;ont pas de date)</em>}</span>
                {peutSaisirFin && !annulee && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setSaisieFin(proforma.dateFinPrestation ? jourBenin(new Date(proforma.dateFinPrestation)) : jourBenin(new Date()))}
                  >
                    <Edit3 className="mr-1 h-3.5 w-3.5" /> {proforma.dateFinPrestation ? 'Modifier' : 'Saisir'}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
