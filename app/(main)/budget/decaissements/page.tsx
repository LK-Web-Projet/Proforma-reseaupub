'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useRouter } from 'next-nprogress-bar';
import { format } from 'date-fns';
import { AlertTriangle, Check, Eye, FileText, HandCoins, Plus, Send, Undo2, Upload, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDroits } from '@/components/DroitsProvider';
import { BadgeStatutDecaissement } from '@/components/decaissements/BadgeStatutDecaissement';
import { DemandeDecaissementDialog, type CibleDecaissement } from '@/components/decaissements/DemandeDecaissementDialog';
import { ChoixLigneDecaissementDialog } from '@/components/decaissements/ChoixLigneDecaissementDialog';
import { annulerDemandeDecaissement } from '@/components/decaissements/DecaissementsLigne';
import { actionDecaissement, DetailDecaissementDialog, FactureDialog, MotifDialog, OrienterDialog, PayerDialog, PreuveDialog, ReliquatDialog } from '@/components/decaissements/ActionsDecaissement';
import type { DecaissementEcran } from '@/components/decaissements/types';
import { CATEGORIE_DEPENSE_LABELS, type CategorieDepenseValue } from '@/lib/budgetTypes';
import { LIBELLES_ONGLET_DECAISSEMENT, ONGLETS_DECAISSEMENT, type OngletDecaissement } from '@/lib/decaissements/regles';
import { cn } from '@/lib/utils';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

type Fenetre = { type: 'orienter' | 'refuser' | 'refuserPreuve' | 'payer' | 'preuve' | 'facture' | 'reliquat'; d: DecaissementEcran } | null;

const LIBELLE_PREUVE: Record<string, { texte: string; classe: string }> = {
  ATTENDUE: { texte: 'Preuve attendue', classe: 'text-amber-700' },
  RAPPEL: { texte: 'Preuve attendue depuis plus de 24 h', classe: 'text-orange-700' },
  RETARD: { texte: 'Preuve en retard (plus de 72 h)', classe: 'text-red-700 font-medium' },
};

/**
 * Décaissements (docs/plan-decaissements-budget.md), en onglets : mes demandes (chacun), à valider
 * (hors budget : comptable et administrateurs), à orienter (comptable, direction), à payer (personnes
 * autorisées sur la caisse, comptable), preuve attendue, en retard, historique.
 */
function PageDecaissements() {
  const { utilisateur } = useDroits();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const demande = searchParams.get('onglet');
  const onglet: OngletDecaissement = (ONGLETS_DECAISSEMENT as readonly string[]).includes(demande ?? '') ? (demande as OngletDecaissement) : 'mes';

  const [decaissements, setDecaissements] = useState<DecaissementEcran[]>([]);
  const [onglets, setOnglets] = useState<{ cle: OngletDecaissement; nb: number | null }[]>([{ cle: 'mes', nb: null }]);
  const [departements, setDepartements] = useState<{ id: string; nom: string }[]>([]);
  const [mesRetards, setMesRetards] = useState<{ nb: number; montant: number }>({ nb: 0, montant: 0 });
  const [chargement, setChargement] = useState(true);
  const [cible, setCible] = useState<CibleDecaissement | null>(null);
  const [choixLigne, setChoixLigne] = useState(false);
  const [fenetre, setFenetre] = useState<Fenetre>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      const res = await fetch(`/api/decaissements?onglet=${onglet}`);
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        // Lien vers un onglet qu'on ne voit pas : retour à « Mes demandes ».
        router.replace(pathname);
        return;
      }
      if (!res.ok) throw new Error(data.error);
      setDecaissements(data.decaissements ?? []);
      setOnglets(data.onglets ?? []);
      setDepartements(data.mesDepartements ?? []);
      setMesRetards(data.mesRetards ?? { nb: 0, montant: 0 });
    } catch {
      setDecaissements([]);
      toast.error('Impossible de charger les décaissements.');
    } finally {
      setChargement(false);
    }
  }, [onglet, pathname, router]);

  useEffect(() => {
    void charger();
  }, [charger]);

  const changerOnglet = (o: OngletDecaissement) => router.replace(o === 'mes' ? pathname : `${pathname}?onglet=${o}`);
  const fermer = useCallback(() => setFenetre(null), []);

  const valider = async (d: DecaissementEcran) => {
    if (!window.confirm(`Valider la demande hors budget ${d.numero} ? Elle ira au comptable, qui choisira le moyen de paiement et la caisse.`)) return;
    setEnCours(d.id);
    if (await actionDecaissement(d.id, { action: 'valider' })) {
      toast.success(`${d.numero} validé.`);
      await charger();
    }
    setEnCours(null);
  };

  const voirDemandeur = onglet !== 'mes';

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Décaissements</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Demandez un décaissement sur une ligne de budget, ou sans budget.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setChoixLigne(true)} title="Choisir un budget et une de ses lignes">
            <HandCoins className="mr-2 h-4 w-4" />
            Décaissement sur budget
          </Button>
          <Button variant="outline" onClick={() => setCible({ type: 'horsBudget', departements })} title="Campagne sans budget, ou dépense prévue dans aucun budget">
            <Plus className="mr-2 h-4 w-4" />
            Demande sans budget
          </Button>
        </div>
      </div>

      {mesRetards.nb > 0 && (
        <div className="mb-4 flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Vous avez <strong>{fcfa(mesRetards.montant)}</strong> payés sans preuve depuis plus de 72 h. Sans preuve, ce montant pourra être retenu sur votre rémunération de fin de mois. Joignez vos preuves dans « Mes demandes ».
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-3" role="tablist" aria-label="Onglets des décaissements">
        {onglets.map((o) => (
          <Button
            key={o.cle}
            role="tab"
            aria-selected={onglet === o.cle}
            size="sm"
            variant={onglet === o.cle ? 'default' : 'outline'}
            onClick={() => changerOnglet(o.cle)}
            className="gap-1.5"
          >
            {LIBELLES_ONGLET_DECAISSEMENT[o.cle]}
            {o.nb !== null && o.nb > 0 && (
              <span className={cn('rounded-full px-1.5 text-[11px] leading-5', onglet === o.cle ? 'bg-white/20' : o.cle === 'en-retard' ? 'bg-red-100 text-red-700' : 'bg-muted')}>{o.nb}</span>
            )}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50">
                <TableHead className="pl-6">Numéro</TableHead>
                <TableHead>Date</TableHead>
                {voirDemandeur && <TableHead>Demandeur</TableHead>}
                <TableHead>Pour</TableHead>
                <TableHead>Objet</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>Étape</TableHead>
                <TableHead className="pr-6 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {chargement ? (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Chargement…</TableCell></TableRow>
              ) : decaissements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-10">
                    <HandCoins className="mx-auto mb-2 h-6 w-6 opacity-50" />
                    Rien dans cet onglet.
                  </TableCell>
                </TableRow>
              ) : (
                decaissements.map((d) => {
                  const a = new Set(d.actions ?? []);
                  const etiquette = d.statut === 'PAYEE' && d.etatPreuve ? LIBELLE_PREUVE[d.etatPreuve] : undefined;
                  // Paiement sur devis : c'est la facture du prestataire qui est attendue.
                  const preuve = etiquette && d.factureAttendue ? { ...etiquette, texte: etiquette.texte.replace('Preuve', 'Facture du prestataire') } : etiquette;
                  return (
                    <TableRow key={d.id} className="align-top">
                      <TableCell className="pl-6 font-medium whitespace-nowrap">
                        <button type="button" className="hover:underline" onClick={() => setDetailId(d.id)} title="Voir le détail">{d.numero}</button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{format(new Date(d.createdAt), 'dd/MM/yyyy')}</TableCell>
                      {voirDemandeur && (
                        <TableCell className="text-sm">
                          {d.demandeParNom || d.demandeParEmail}
                          {d.demandeurEnRetard && (
                            <span className="ml-1 inline-flex items-center text-amber-700" title="Preuves en retard (plus de 72 h)">
                              <AlertTriangle className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-sm">
                        {d.horsBudget && d.invoice ? (
                          <>
                            <span className="font-medium text-violet-800">Campagne sans budget</span>
                            <div className="text-xs text-muted-foreground">{d.invoice.numero} — {d.invoice.nomCampagne || d.invoice.objet}</div>
                          </>
                        ) : d.horsBudget ? (
                          <>
                            <span className="font-medium text-amber-800">Hors budget</span>
                            <span className="text-muted-foreground"> · {d.departement?.nom ?? '—'}</span>
                            {d.categorie && <div className="text-xs text-muted-foreground">{CATEGORIE_DEPENSE_LABELS[d.categorie as CategorieDepenseValue] ?? d.categorie}</div>}
                          </>
                        ) : d.demandeBudget ? (
                          <Link href={`/budget/demandes/${d.demandeBudget.id}?ligne=${d.ligne?.id ?? ''}`} className="hover:underline">
                            <span className="font-medium">{d.demandeBudget.numero}</span>
                            {d.ligne && <div className="text-xs text-muted-foreground">{d.ligne.designation}</div>}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell className="text-sm max-w-[260px]">
                        <div className="truncate" title={d.objet}>{d.objet}</div>
                        <div className="text-xs text-muted-foreground">Pour {d.beneficiaireNom}{d.beneficiaireTelephone ? ` · ${d.beneficiaireTelephone}` : ''}</div>
                        {d.fournisseur && (
                          <div className="text-xs text-muted-foreground">
                            {d.commande ? `${d.natureCommande === 'SOLDE' ? 'Solde' : 'Avance'} du bon ${d.commande.numero}` : d.factureAttendue ? 'Sur devis' : d.factureFournisseur ? `Facture ${d.factureFournisseur.reference}` : ''}
                          </div>
                        )}
                        {d.statut === 'REFUSEE' && d.motifRefus && <div className="text-xs text-red-600">Refus : {d.motifRefus}</div>}
                        {d.statut === 'PAYEE' && d.motifPreuveRefusee && <div className="text-xs text-red-600">Preuve refusée : {d.motifPreuveRefusee}</div>}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {fcfa(Number(d.montant))}
                        {d.montantReliquat != null && <div className="text-[11px] text-emerald-700">dont {fcfa(Number(d.montantReliquat))} rendus</div>}
                      </TableCell>
                      <TableCell className="text-sm">
                        <BadgeStatutDecaissement statut={d.statut} />
                        {(d.statut === 'A_PAYER' || d.statut === 'PAYEE' || d.statut === 'JUSTIFIEE') && d.cashRegister && (
                          <div className="text-[11px] text-muted-foreground mt-1">{d.moyenPaiement?.nom ?? d.modePaiement} · {d.cashRegister.name}</div>
                        )}
                        {preuve && <div className={cn('text-[11px] mt-1', preuve.classe)}>{preuve.texte}</div>}
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex flex-col items-end gap-1">
                          {a.has('valider') && !a.has('orienter') && (
                            <Button size="sm" className="gap-1 bg-green-600 hover:bg-green-700" loading={enCours === d.id} onClick={() => void valider(d)}>
                              <Check className="h-3.5 w-3.5" /> Valider
                            </Button>
                          )}
                          {a.has('orienter') && (
                            <Button size="sm" variant={d.statut === 'A_PAYER' ? 'ghost' : 'default'} className={cn('gap-1', d.statut === 'A_PAYER' && 'h-7 px-2 text-xs')} onClick={() => setFenetre({ type: 'orienter', d })}>
                              <Send className="h-3.5 w-3.5" /> {d.statut === 'A_VALIDER' ? 'Valider et envoyer' : d.statut === 'A_PAYER' ? 'Changer moyen / caisse' : 'Envoyer à la caisse'}
                            </Button>
                          )}
                          {a.has('payer') && (
                            <Button size="sm" className="gap-1" onClick={() => setFenetre({ type: 'payer', d })}>
                              <Wallet className="h-3.5 w-3.5" /> Payer
                            </Button>
                          )}
                          {a.has('joindrePreuve') && d.statut === 'PAYEE' && (d.factureAttendue && !d.factureFournisseur ? (
                            <Button size="sm" variant="outline" className="gap-1" onClick={() => setFenetre({ type: 'facture', d })}>
                              <FileText className="h-3.5 w-3.5" /> Joindre la facture
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" className="gap-1" onClick={() => setFenetre({ type: 'preuve', d })}>
                              <Upload className="h-3.5 w-3.5" /> Joindre la preuve
                            </Button>
                          ))}
                          {a.has('refuserPreuve') && (
                            <>
                              <Button size="sm" variant="ghost" className="gap-1 h-7 px-2 text-xs" onClick={() => setDetailId(d.id)}>
                                <Eye className="h-3 w-3" /> Voir la preuve
                              </Button>
                              <Button size="sm" variant="ghost" className="gap-1 h-7 px-2 text-xs text-red-600" onClick={() => setFenetre({ type: 'refuserPreuve', d })}>
                                <X className="h-3 w-3" /> Refuser la preuve
                              </Button>
                            </>
                          )}
                          {a.has('reliquat') && (
                            <Button size="sm" variant="ghost" className="gap-1 h-7 px-2 text-xs" onClick={() => setFenetre({ type: 'reliquat', d })} title="Une partie de l'argent revient à la caisse">
                              <Undo2 className="h-3 w-3" /> Retour de reliquat
                            </Button>
                          )}
                          {a.has('refuser') && (
                            <Button size="sm" variant="ghost" className="gap-1 h-7 px-2 text-xs text-red-600" onClick={() => setFenetre({ type: 'refuser', d })}>
                              <X className="h-3 w-3" /> Refuser
                            </Button>
                          )}
                          {a.has('annuler') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-red-600"
                              loading={enCours === d.id}
                              onClick={async () => {
                                setEnCours(d.id);
                                if (await annulerDemandeDecaissement(d)) await charger();
                                setEnCours(null);
                              }}
                            >
                              Annuler ma demande
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ChoixLigneDecaissementDialog
        ouvert={choixLigne}
        onClose={() => setChoixLigne(false)}
        onChoisie={(ligne) => {
          setChoixLigne(false);
          setCible({ type: 'budget', ligne: { id: ligne.id, designation: ligne.designation, reste: ligne.reste } });
        }}
      />
      <DemandeDecaissementDialog cible={cible} nomParDefaut={utilisateur?.nom ?? ''} onClose={() => setCible(null)} onCree={() => void charger()} />
      <OrienterDialog d={fenetre?.type === 'orienter' ? fenetre.d : null} onClose={fermer} onFait={() => void charger()} />
      <MotifDialog d={fenetre?.type === 'refuser' ? fenetre.d : null} action="refuser" onClose={fermer} onFait={() => void charger()} />
      <MotifDialog d={fenetre?.type === 'refuserPreuve' ? fenetre.d : null} action="refuserPreuve" onClose={fermer} onFait={() => void charger()} />
      <PayerDialog d={fenetre?.type === 'payer' ? fenetre.d : null} onClose={fermer} onFait={() => void charger()} />
      <PreuveDialog d={fenetre?.type === 'preuve' ? fenetre.d : null} onClose={fermer} onFait={() => void charger()} />
      <FactureDialog d={fenetre?.type === 'facture' ? fenetre.d : null} onClose={fermer} onFait={() => void charger()} />
      <ReliquatDialog d={fenetre?.type === 'reliquat' ? fenetre.d : null} onClose={fermer} onFait={() => void charger()} />
      <DetailDecaissementDialog id={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

export default function DecaissementsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Chargement…</p>}>
      <PageDecaissements />
    </Suspense>
  );
}
