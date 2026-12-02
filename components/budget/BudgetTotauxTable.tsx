'use client';

const formatMontant = (value: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF' }).format(value);

export interface TotalBudget {
  cle: string;
  nom: string;
  nbLignes: number;
  demande: number;
  accorde: number;
  consomme: number;
}

/** Petit résumé sous les lignes d'un budget (par département, par catégorie), avec son total. */
export function BudgetTotauxTable({
  titre,
  totaux,
  afficherAccorde,
  afficherConsomme,
}: {
  titre: string;
  totaux: TotalBudget[];
  afficherAccorde: boolean;
  afficherConsomme: boolean;
}) {
  if (totaux.length === 0) return null;
  const somme = (champ: 'demande' | 'accorde' | 'consomme') => totaux.reduce((s, t) => s + t[champ], 0);
  return (
    <div className="text-sm min-w-0 overflow-x-auto">
      <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">{titre}</p>
      <table className="w-full">
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th className="text-left font-normal pr-4"></th>
            <th className="text-right font-normal">Demandé</th>
            {afficherAccorde && <th className="text-right font-normal pl-3">Accordé</th>}
            {afficherConsomme && <th className="text-right font-normal pl-3">Consommé</th>}
          </tr>
        </thead>
        <tbody>
          {totaux.map((t) => (
            <tr key={t.cle}>
              <td className="pr-4 py-0.5">
                {t.nom}
                <span className="text-xs text-muted-foreground whitespace-nowrap"> · {t.nbLignes} ligne{t.nbLignes > 1 ? 's' : ''}</span>
              </td>
              <td className="text-right py-0.5 whitespace-nowrap font-medium">{formatMontant(t.demande)}</td>
              {afficherAccorde && <td className="text-right py-0.5 pl-3 whitespace-nowrap text-muted-foreground">{formatMontant(t.accorde)}</td>}
              {afficherConsomme && <td className="text-right py-0.5 pl-3 whitespace-nowrap text-muted-foreground">{formatMontant(t.consomme)}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-semibold">
            <td className="pr-4 py-1">Total</td>
            <td className="text-right py-1 whitespace-nowrap">{formatMontant(somme('demande'))}</td>
            {afficherAccorde && <td className="text-right py-1 pl-3 whitespace-nowrap">{formatMontant(somme('accorde'))}</td>}
            {afficherConsomme && <td className="text-right py-1 pl-3 whitespace-nowrap">{formatMontant(somme('consomme'))}</td>}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
