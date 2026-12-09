import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/ui/card';
import { Button } from '@/shared/ui/button';
import { FileText, Upload, Edit, Download, Users } from 'lucide-react';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

export default function PitchDeckPage() {
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    listSpokeEntities('pitch_slide', { limit: 100 })
      .then((rows) => {
        if (active) setSlides(rows || []);
      })
      .catch(() => {
        if (active) setSlides([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight mb-0.5 flex items-center gap-2">
            <FileText className="size-5 text-primary" /> Pitch Deck
          </h1>
          <p className="text-xs text-muted-foreground">Collaborate, edit, and share your investor deck. Backed by saas.entities.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm"><Upload className="size-3.5 mr-1.5" /> Upload Slide</Button>
          <Button variant="default" size="sm"><Edit className="size-3.5 mr-1.5" /> New Slide</Button>
          <Button variant="ghost" size="sm"><Download className="size-3.5 mr-1.5" /> Download PDF</Button>
        </div>
      </div>
      {loading ? (
        <div className="text-sm text-brand-muted p-8 text-center">Loading slides...</div>
      ) : slides.length === 0 ? (
        <Card className="p-8 text-center text-sm text-brand-muted">
          No pitch deck slides stored in saas.entities yet.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {slides.map((slide) => (
            <Card key={slide.id} className="hover:shadow-lg transition-shadow cursor-pointer">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <FileText className="size-5 text-brand-primary" /> {slide.title || slide.name}
                </CardTitle>
                <span className={`px-2 py-1 rounded-full text-xs font-medium
                  ${slide.status === 'Published' ? 'bg-status-ok/10 text-status-ok' :
                    slide.status === 'Draft' ? 'bg-brand-surface text-brand-muted' : 'bg-status-warn/10 text-status-warn'}`}>
                  {slide.status || 'Draft'}
                </span>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Users className="size-4" /> {slide.owner || 'Unassigned'}
                </div>
                <Button size="sm" variant="outline"><Edit className="size-4 mr-1" /> Edit</Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
