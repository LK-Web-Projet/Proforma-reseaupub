'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** Bouton « Relevé de compte » : période, puis PDF. `url` : /api/clients/[id]/releve ou /api/fournisseurs/[id]/releve. */
export function ReleveCompteButton({ url }: { url: string }) {
  const [du, setDu] = useState(`${new Date().getFullYear()}-01-01`);
  const [au, setAu] = useState(new Date().toISOString().slice(0, 10));
  const params = new URLSearchParams({ ...(du ? { du } : {}), ...(au ? { au } : {}) });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <FileText className="mr-2 h-4 w-4" /> Relevé de compte
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="releve-du">Du</Label>
            <Input id="releve-du" type="date" value={du} max={au || undefined} onChange={(e) => setDu(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="releve-au">Au</Label>
            <Input id="releve-au" type="date" value={au} min={du || undefined} onChange={(e) => setAu(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Sans date de début : depuis l&apos;origine. Le solde d&apos;avant la période est repris en première ligne.</p>
        <Button asChild size="sm" className="w-full">
          <a href={`${url}?${params}`} target="_blank" rel="noopener noreferrer">
            Ouvrir le PDF
          </a>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
