"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { useActionEnCours } from "@/lib/useActionEnCours";
import { Indicateur } from "@/components/ui/indicateur";
import { ChevronLeft, Users, Plus, KeyRound, Pencil, LogOut } from "lucide-react";
import { DepartementsUtilisateur, type DepartementOption } from "@/components/parametres/DepartementsUtilisateur";

interface Role {
  id: string;
  nom: string;
}

interface AppUser {
  id: string;
  email: string;
  nom: string;
  active: boolean;
  createdAt: string;
  role: { id: string; nom: string };
  /** Départements du compte (budgets collectifs). */
  departements?: { departementId: string; responsable?: boolean }[];
  /** Connexion interne (docs/plan-auth-interne.md). */
  aUnMotDePasse?: boolean;
  doitChangerMotDePasse?: boolean;
  sessionSansExpiration?: boolean;
  derniereConnexion?: string | null;
  connexionPrecedente?: string | null;
  /** Appareils où le compte est connecté en ce moment. */
  appareilsConnectes?: number;
}

// Mot de passe provisoire proposé (sans caractères faciles à confondre), à communiquer à l'utilisateur.
function proposerMotDePasse(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const tirage = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(tirage, (n) => alphabet[n % alphabet.length]).join("");
}

const dateConnexion = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "jamais";

const emptyForm = { email: "", nom: "", password: "", roleId: "", sessionSansExpiration: false };

export default function UtilisateursPage() {
  const { enCours, lancer } = useActionEnCours();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [departements, setDepartements] = useState<DepartementOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  // Modification d'un compte (nom, e-mail, connexions).
  const [editTarget, setEditTarget] = useState<AppUser | null>(null);
  const [editForm, setEditForm] = useState({ nom: "", email: "" });
  const [isEditing, setIsEditing] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        fetch("/api/users"),
        fetch("/api/roles"),
      ]);
      if (usersRes.status === 403 || rolesRes.status === 403) {
        setForbidden(true);
        return;
      }
      if (!usersRes.ok || !rolesRes.ok) throw new Error();
      setUsers(await usersRes.json());
      setRoles(await rolesRes.json());
      const depRes = await fetch("/api/departements");
      if (depRes.ok) setDepartements(await depRes.json());
    } catch {
      toast.error("Erreur lors de la récupération des utilisateurs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setForm({ ...emptyForm, roleId: roles[0]?.id ?? "" });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(typeof err.error === "string" ? err.error : "Impossible de créer le compte.");
      }
      toast.success("Compte créé !");
      setIsModalOpen(false);
      await fetchData();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, roleId: string) => {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err.error === "string" ? err.error : "Erreur lors du changement de rôle.");
      }
      toast.success("Rôle mis à jour !");
      await fetchData();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur lors du changement de rôle.");
    }
  };

  const handleToggleActive = async (user: AppUser) => {
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !user.active }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err.error === "string" ? err.error : "Erreur lors de la mise à jour du compte.");
      }
      toast.success(user.active ? "Compte désactivé." : "Compte réactivé.");
      await fetchData();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de la mise à jour du compte.");
    }
  };

  const openEdit = (user: AppUser) => {
    setEditTarget(user);
    setEditForm({ nom: user.nom, email: user.email });
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setIsEditing(true);
    try {
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: editForm.nom, email: editForm.email }),
      });
      const err = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof err.error === "string" ? err.error : "Enregistrement impossible.");
      toast.success(editForm.email.trim().toLowerCase() !== editTarget.email.toLowerCase() ? "Compte enregistré. L'utilisateur se connectera avec le nouvel e-mail." : "Compte enregistré.");
      setEditTarget(null);
      await fetchData();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur.");
    } finally {
      setIsEditing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!editTarget) return;
    setIsDisconnecting(true);
    try {
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deconnecter: true }),
      });
      if (!res.ok) throw new Error();
      toast.success(`${editTarget.nom} est déconnecté de tous ses appareils.`);
      setEditTarget((u) => (u ? { ...u, appareilsConnectes: 0 } : u));
      await fetchData();
    } catch {
      toast.error("Déconnexion impossible.");
    } finally {
      setIsDisconnecting(false);
    }
  };

  const openReset = (user: AppUser) => {
    setResetTarget(user);
    setResetPassword("");
  };

  const handleSansExpiration = async (user: AppUser) => {
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSansExpiration: !user.sessionSansExpiration }),
      });
      if (!res.ok) throw new Error();
      toast.success(user.sessionSansExpiration ? "Connexion limitée à 7 jours sans venir." : "Connexion sans expiration (1 an, renouvelée à l'usage).");
      await fetchData();
    } catch {
      toast.error("Erreur lors de la mise à jour du compte.");
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setIsResetting(true);
    try {
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: resetPassword }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(typeof err.error === "string" ? err.error : "Impossible de changer le mot de passe.");
      }
      toast.success(resetTarget.sessionSansExpiration ? "Mot de passe changé. Le compte est déconnecté de partout." : "Mot de passe provisoire enregistré. L'utilisateur devra le changer à sa prochaine connexion.");
      setResetTarget(null);
      setResetPassword("");
      await fetchData();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur.");
    } finally {
      setIsResetting(false);
    }
  };

  if (forbidden) {
    return (
      <div className="max-w-5xl mx-auto text-center py-20 text-muted-foreground">
        Accès réservé aux administrateurs.
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-8">
        <Button asChild variant="ghost" size="icon" className="rounded-full">
          <Link href="/parametres"><ChevronLeft className="w-5 h-5" /></Link>
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold flex items-center gap-3">
            <Users className="h-6 w-6 text-blue-700" />
            Utilisateurs
          </h1>
          <p className="text-gray-500 mt-1 text-sm">Créez des comptes et attribuez-leur un rôle.</p>
        </div>
        <Button onClick={openCreate} disabled={roles.length === 0}>
          <Plus className="mr-2 h-4 w-4" /> Créer un compte
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Départements</TableHead>
                <TableHead className="text-center">Actif</TableHead>
                <TableHead className="text-center" title="Compte d'agent (ex. agent IA) : connexion d'un an au lieu de 7 jours sans venir">Sans expiration</TableHead>
                <TableHead className="text-center">Compte</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center h-24">Chargement...</TableCell></TableRow>
              ) : users.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center h-24 text-muted-foreground">Aucun utilisateur.</TableCell></TableRow>
              ) : (
                users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">
                      {user.nom}
                      <div className="text-[11px] font-normal text-muted-foreground">Dernière connexion : {dateConnexion(user.derniereConnexion)}</div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{user.email}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                      <Select value={user.role.id} onValueChange={(v) => lancer(`role:${user.id}`, () => handleRoleChange(user.id, v))} disabled={enCours(`role:${user.id}`)}>
                        <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.nom}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {enCours(`role:${user.id}`) && <Indicateur label="Changement de rôle…" />}
                      </div>
                    </TableCell>
                    <TableCell>
                      <DepartementsUtilisateur
                        userId={user.id}
                        valeur={(user.departements ?? []).map((d) => d.departementId)}
                        responsables={(user.departements ?? []).filter((d) => d.responsable).map((d) => d.departementId)}
                        departements={departements}
                        onChange={(ids, responsables) =>
                          setUsers((prev) =>
                            prev.map((u) => (u.id === user.id ? { ...u, departements: ids.map((departementId) => ({ departementId, responsable: responsables.includes(departementId) })) } : u))
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Switch checked={user.active} onCheckedChange={() => lancer(`actif:${user.id}`, () => handleToggleActive(user))} disabled={enCours(`actif:${user.id}`)} />
                        {enCours(`actif:${user.id}`) && <Indicateur label="Mise à jour du compte…" />}
                        {!user.active && <Badge variant="destructive" className="text-[10px]">Désactivé</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Switch checked={!!user.sessionSansExpiration} onCheckedChange={() => lancer(`expiration:${user.id}`, () => handleSansExpiration(user))} disabled={enCours(`expiration:${user.id}`)} />
                        {enCours(`expiration:${user.id}`) && <Indicateur label="Mise à jour du compte…" />}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" size="icon" title="Modifier le compte (nom, e-mail, connexions)" onClick={() => openEdit(user)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Donner un mot de passe provisoire" onClick={() => openReset(user)}>
                          <KeyRound className="h-4 w-4" />
                        </Button>
                        {user.aUnMotDePasse === false && <Badge variant="destructive" className="text-[10px]">Aucun</Badge>}
                        {user.aUnMotDePasse && user.doitChangerMotDePasse && <Badge variant="secondary" className="text-[10px]">Provisoire</Badge>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Créer un compte</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="nom">Nom</Label>
              <Input id="nom" value={form.nom} onChange={(e) => setForm((p) => ({ ...p, nom: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} required />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Mot de passe provisoire</Label>
                <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setForm((p) => ({ ...p, password: proposerMotDePasse() }))}>Proposer</Button>
              </div>
              <Input id="password" type="text" autoComplete="off" minLength={8} value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} required />
              <p className="text-xs text-muted-foreground">
                Au moins 8 caractères. Communiquez-le à l&apos;utilisateur en dehors de l&apos;application : il le changera à sa première connexion.
              </p>
            </div>
            <div className="flex items-start justify-between gap-3 rounded-md border p-3">
              <div>
                <Label htmlFor="sansExpiration">Connexion sans expiration</Label>
                <p className="text-xs text-muted-foreground">Pour un compte d&apos;agent (ex. agent IA) : connecté 1 an, renouvelé à l&apos;usage. Son mot de passe n&apos;est pas provisoire.</p>
              </div>
              <Switch id="sansExpiration" checked={form.sessionSansExpiration} onCheckedChange={(v) => setForm((p) => ({ ...p, sessionSansExpiration: v }))} />
            </div>
            <div className="space-y-2">
              <Label>Rôle</Label>
              <Select value={form.roleId} onValueChange={(v) => setForm((p) => ({ ...p, roleId: v }))}>
                <SelectTrigger><SelectValue placeholder="Choisir un rôle" /></SelectTrigger>
                <SelectContent>
                  {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.nom}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>Annuler</Button>
              <Button type="submit" loading={isSaving} disabled={isSaving || !form.roleId}>
                {isSaving ? "Création..." : "Créer le compte"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Modifier le compte</DialogTitle>
          </DialogHeader>
          {editTarget && (
            <form onSubmit={handleEdit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="editNom">Nom</Label>
                <Input id="editNom" value={editForm.nom} maxLength={100} onChange={(e) => setEditForm((p) => ({ ...p, nom: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editEmail">E-mail (identifiant de connexion)</Label>
                <Input id="editEmail" type="email" value={editForm.email} onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))} required />
                <p className="text-xs text-muted-foreground">S&apos;il change, prévenez l&apos;utilisateur : il se connectera avec le nouvel e-mail.</p>
              </div>
              <div className="rounded-md border p-3 text-sm space-y-1">
                <p><span className="text-muted-foreground">Dernière connexion :</span> {dateConnexion(editTarget.derniereConnexion)}</p>
                <p><span className="text-muted-foreground">Connexion précédente :</span> {dateConnexion(editTarget.connexionPrecedente)}</p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span><span className="text-muted-foreground">Appareils connectés :</span> {editTarget.appareilsConnectes ?? 0}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => void handleDisconnect()} disabled={isDisconnecting || !editTarget.appareilsConnectes}>
                    <LogOut className="h-4 w-4 mr-1" />
                    {isDisconnecting ? "Déconnexion..." : "Déconnecter de partout"}
                  </Button>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>Annuler</Button>
                <Button type="submit" loading={isEditing} disabled={isEditing || editForm.nom.trim().length < 2}>
                  {isEditing ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetTarget} onOpenChange={(open) => !open && setResetTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mot de passe provisoire</DialogTitle>
          </DialogHeader>
          {resetTarget && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Nouveau mot de passe pour <span className="font-medium text-foreground">{resetTarget.nom}</span> ({resetTarget.email}).
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="resetPassword">Nouveau mot de passe</Label>
                  <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setResetPassword(proposerMotDePasse())}>Proposer</Button>
                </div>
                <Input
                  id="resetPassword"
                  type="text"
                  autoComplete="off"
                  minLength={8}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  required
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">
                  Au moins 8 caractères. L&apos;utilisateur est déconnecté de partout et devra le changer à sa prochaine connexion (sauf compte sans expiration). Communiquez-le en dehors de l&apos;application.
                </p>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>Annuler</Button>
                <Button type="submit" loading={isResetting} disabled={isResetting || resetPassword.length < 8}>
                  {isResetting ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
