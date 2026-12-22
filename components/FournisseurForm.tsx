'use client';

import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Fournisseur } from './FournisseurModal';
import { TYPE_FOURNISSEUR_VALUES, resolveTypeFournisseur } from '@/lib/typeFournisseur';

interface FournisseurFormProps {
  onSubmit: (data: Omit<Fournisseur, 'id' | 'actif'>) => void;
  initialData?: Fournisseur | null;
  isSubmitting: boolean;
  /** Création : fiche préremplie (ex. d'après la facture normalisée du prestataire). */
  prefill?: Partial<Pick<Fournisseur, 'entreprise' | 'nom' | 'prenom' | 'email' | 'contact' | 'adresse' | 'ifu'>> | null;
}

const domainOptions = ["Informatique", "BTP", "Communication", "Prestation de service"];

export function FournisseurForm({ onSubmit, initialData, isSubmitting, prefill }: FournisseurFormProps) {
  const [formData, setFormData] = useState({
    entreprise: '',
    nom: '',
    prenom: '',
    ifu: '',
    email: '',
    contact: '',
    domaineActivite: '',
    adresse: '',
    typeFournisseur: TYPE_FOURNISSEUR_VALUES[0] as string,
    dateDebutContrat: '',
    dateFinContrat: '',
  });
  const [isOtherDomain, setIsOtherDomain] = useState(false);

  useEffect(() => {
    if (initialData) {
      const initialDomain = initialData.domaineActivite || '';
      const isCustomDomain = initialDomain && !domainOptions.includes(initialDomain);

      setFormData({
        entreprise: initialData.entreprise || '',
        nom: initialData.nom || '',
        prenom: initialData.prenom || '',
        ifu: initialData.ifu || '',
        email: initialData.email || '',
        contact: initialData.contact || '',
        domaineActivite: initialDomain,
        adresse: initialData.adresse || '',
        typeFournisseur: resolveTypeFournisseur(initialData.typeFournisseur),
        dateDebutContrat: initialData.dateDebutContrat ? initialData.dateDebutContrat.slice(0, 10) : '',
        dateFinContrat: initialData.dateFinContrat ? initialData.dateFinContrat.slice(0, 10) : '',
      });

      setIsOtherDomain(!!isCustomDomain);

    } else {
      // Reset form for new entry (ou fiche préremplie)
      setFormData({
        entreprise: prefill?.entreprise || '',
        nom: prefill?.nom || '',
        prenom: prefill?.prenom || '',
        ifu: prefill?.ifu || '',
        email: prefill?.email || '',
        contact: prefill?.contact || '',
        domaineActivite: '',
        adresse: prefill?.adresse || '',
        typeFournisseur: TYPE_FOURNISSEUR_VALUES[0],
        dateDebutContrat: '',
        dateFinContrat: '',
      });
      setIsOtherDomain(false);
    }
  }, [initialData, prefill]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleDomainChange = (value: string) => {
    if (value === 'Autre') {
      setIsOtherDomain(true);
      setFormData((prev) => ({ ...prev, domaineActivite: '' }));
    } else {
      setIsOtherDomain(false);
      setFormData((prev) => ({ ...prev, domaineActivite: value }));
    }
  };

  const handleTypeChange = (value: string) => {
    setFormData((prev) => ({ ...prev, typeFournisseur: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      email: formData.email.trim() || null,
      ifu: formData.ifu.replace(/[\s.\-/]/g, '').toUpperCase() || null,
      dateDebutContrat: formData.dateDebutContrat || null,
      dateFinContrat: formData.dateFinContrat || null,
    });
  };

  const selectValue = isOtherDomain ? 'Autre' : formData.domaineActivite;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="entreprise">Entreprise ou Nom &amp; Prénom *</label>
        <Input
          id="entreprise"
          name="entreprise"
          value={formData.entreprise}
          onChange={handleChange}
          placeholder="Ex : ACME SARL ou Jean Dupont"
          required
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="ifu">IFU</label>
        <Input
          id="ifu"
          name="ifu"
          value={formData.ifu}
          onChange={handleChange}
          placeholder="13 chiffres au Bénin (facultatif)"
          maxLength={30}
          pattern="[0-9A-Za-z .\-/]*"
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label htmlFor="typeFournisseur">Type de prestataire *</label>
          <Select onValueChange={handleTypeChange} value={formData.typeFournisseur}>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner un type" />
            </SelectTrigger>
            <SelectContent>
              {TYPE_FOURNISSEUR_VALUES.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <label htmlFor="domaineActivite">Domaine d&apos;activité</label>
          <Select onValueChange={handleDomainChange} value={selectValue}>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner un domaine" />
            </SelectTrigger>
            <SelectContent>
              {domainOptions.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
              <SelectItem value="Autre">Autre</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {isOtherDomain && (
        <div className="space-y-2">
          <label htmlFor="customDomaineActivite">
            Domaine d&apos;activité (personnalisé)
          </label>
          <Input
            id="customDomaineActivite"
            name="domaineActivite"
            value={formData.domaineActivite}
            onChange={handleChange}
            placeholder="Précisez le domaine d'activité"
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label htmlFor="contact">Contact *</label>
          <Input
            id="contact"
            name="contact"
            value={formData.contact}
            onChange={handleChange}
            required
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="email">Email</label>
          <Input
            id="email"
            name="email"
            type="email"
            value={formData.email}
            onChange={handleChange}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <label htmlFor="dateDebutContrat">Début de contrat</label>
          <Input
            id="dateDebutContrat"
            name="dateDebutContrat"
            type="date"
            value={formData.dateDebutContrat}
            onChange={handleChange}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="dateFinContrat">Fin de contrat</label>
          <Input
            id="dateFinContrat"
            name="dateFinContrat"
            type="date"
            value={formData.dateFinContrat}
            onChange={handleChange}
          />
        </div>
      </div>
      <div className="space-y-2">
        <label htmlFor="adresse">Adresse</label>
        <Input
          id="adresse"
          name="adresse"
          value={formData.adresse}
          onChange={handleChange}
        />
      </div>
      <div className="flex justify-end pt-4">
        <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
          {isSubmitting ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}
