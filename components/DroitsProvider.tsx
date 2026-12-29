'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { aLeDroit, type DroitsUtilisateur } from '@/lib/permissions';

/** Compte connecté (connexion interne, docs/plan-auth-interne.md). */
export interface UtilisateurConnecte {
  id: string;
  email: string;
  nom: string;
  role: string;
  doitChangerMotDePasse: boolean;
  /** Départements du compte (Paramètres → Utilisateurs) : proposés par défaut à la saisie d'un budget. */
  departementIds?: string[];
}

interface DroitsContexte {
  /** Droits chargés (null pendant le chargement ou si non connecté). */
  droits: DroitsUtilisateur | null;
  /** Compte connecté (null pendant le chargement ou si non connecté). */
  utilisateur: UtilisateurConnecte | null;
  /** Vrai si le serveur répond « non connecté » (session absente, expirée ou coupée). */
  nonConnecte: boolean;
  charge: boolean;
  /** Vrai si l'utilisateur a le droit (faux tant que les droits ne sont pas chargés). */
  peut: (key: string) => boolean;
  recharger: () => void;
}

const Contexte = createContext<DroitsContexte>({ droits: null, utilisateur: null, nonConnecte: false, charge: false, peut: () => false, recharger: () => {} });

/**
 * Charge une fois les droits de l'utilisateur (GET /api/me/droits) pour masquer à l'écran les
 * boutons non autorisés. Purement visuel : chaque route vérifie elle-même le droit.
 */
export function DroitsProvider({ children }: { children: React.ReactNode }) {
  const [droits, setDroits] = useState<DroitsUtilisateur | null>(null);
  const [utilisateur, setUtilisateur] = useState<UtilisateurConnecte | null>(null);
  const [nonConnecte, setNonConnecte] = useState(false);
  const [charge, setCharge] = useState(false);

  const recharger = useCallback(() => {
    fetch('/api/me/droits')
      .then((res) => {
        setNonConnecte(res.status === 401);
        return res.ok ? res.json() : null;
      })
      .then((d) => {
        setDroits(d);
        setUtilisateur(d?.utilisateur ?? null);
      })
      .catch(() => {
        setDroits(null);
        setUtilisateur(null);
      })
      .finally(() => setCharge(true));
  }, []);

  useEffect(() => {
    recharger();
  }, [recharger]);

  const valeur = useMemo<DroitsContexte>(
    () => ({ droits, utilisateur, nonConnecte, charge, peut: (key: string) => aLeDroit(droits, key), recharger }),
    [droits, utilisateur, nonConnecte, charge, recharger]
  );

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useDroits(): DroitsContexte {
  return useContext(Contexte);
}

/** Affiche `children` seulement si l'utilisateur a le droit `cle` (sinon `sinon`, ou rien). */
export function SiDroit({ cle, children, sinon = null }: { cle: string; children: React.ReactNode; sinon?: React.ReactNode }) {
  const { peut } = useDroits();
  return <>{peut(cle) ? children : sinon}</>;
}
