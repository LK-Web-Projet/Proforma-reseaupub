'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, ListTodo, PhoneCall, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ETAPES_A_SUIVRE, momentActivite } from '@/lib/crmActivites';
import type { EtapeClient } from '@/lib/crmEtapes';
import {
  ActiviteDialog,
  CarteActivite,
  proposerDiscussion,
  type Activite,
  type ContactChoix,
  type EnregistrementActivite,
  type ModeActivite,
  type ProformaChoix,
} from '@/components/crm/Activites';

/** Activités d'un client (relues après chaque changement). */
export function useActivitesClient(clientId: string | null) {
  const [activites, setActivites] = useState<Activite[]>([]);
  const [chargement, setChargement] = useState(true);
  const recharger = useCallback(async () => {
    if (!clientId) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/activites`);
      if (res.ok) setActivites(await res.json());
    } finally {
      setChargement(false);
    }
  }, [clientId]);
  useEffect(() => {
    void recharger();
  }, [recharger]);
  return { activites, chargement, recharger };
}

/**
 * Bloc « Prochaines actions » de la fiche : boutons rapides (noter un appel, prévoir, écrire une note)
 * et activités prévues, la plus proche d'abord. Prévient quand un prospect en cours n'a rien de prévu.
 */
export function ProchainesActions({
  clientId,
  clientNom,
  etape,
  activites,
  contacts,
  proformas,
  peutAgir,
  peutChangerEtape,
  onChange,
}: {
  clientId: string;
  clientNom: string;
  etape: EtapeClient;
  activites: Activite[];
  contacts: ContactChoix[];
  proformas: ProformaChoix[];
  peutAgir: boolean;
  /** « En discussion » fait partie des étapes permises : proposer le passage après un échange. */
  peutChangerEtape: boolean;
  onChange: (etapeChangee: boolean) => void;
}) {
  const [mode, setMode] = useState<ModeActivite | null>(null);
  const prevues = useMemo(() => {
    const maintenant = new Date();
    return activites
      .filter((a) => a.statut === 'PLANIFIEE')
      .sort((a, b) => a.dateDebut.localeCompare(b.dateDebut))
      .map((a) => ({ ...a, moment: momentActivite(new Date(a.dateDebut), maintenant) }));
  }, [activites]);
  const aSuivre = (ETAPES_A_SUIVRE as readonly string[]).includes(etape);

  const apres = (r: EnregistrementActivite) => {
    setMode(null);
    onChange(false);
    if (r.proposerDiscussion && peutChangerEtape) proposerDiscussion(clientId, () => onChange(true));
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ListTodo className="h-4 w-4 text-primary" /> Prochaines actions
        </CardTitle>
        {peutAgir && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setMode({ mode: 'creer', type: 'APPEL', statut: 'FAITE' })}>
              <PhoneCall className="mr-1 h-3.5 w-3.5" /> Noter un appel
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setMode({ mode: 'creer', type: 'RENDEZ_VOUS', statut: 'PLANIFIEE' })}>
              <CalendarPlus className="mr-1 h-3.5 w-3.5" /> Prévoir
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setMode({ mode: 'creer', type: 'NOTE', statut: 'FAITE' })}>
              <StickyNote className="mr-1 h-3.5 w-3.5" /> Note
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {prevues.length === 0 ? (
          aSuivre ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Rien de prévu. Un prospect en cours devrait toujours avoir une prochaine action (appel, rendez-vous, relance).</span>
            </div>
          ) : (
            <p className="text-sm italic text-muted-foreground">Rien de prévu.</p>
          )
        ) : (
          prevues.map((a) => (
            <CarteActivite
              key={a.id}
              activite={a}
              onTerminer={(x) => setMode({ mode: 'terminer', activite: x })}
              onDecaler={(x) => setMode({ mode: 'decaler', activite: x })}
              onChange={() => onChange(false)}
            />
          ))
        )}
      </CardContent>
      <ActiviteDialog
        ouvert={!!mode}
        onFermer={() => setMode(null)}
        clientId={clientId}
        clientNom={clientNom}
        mode={mode}
        contacts={contacts}
        proformas={proformas}
        onEnregistre={apres}
      />
    </Card>
  );
}
