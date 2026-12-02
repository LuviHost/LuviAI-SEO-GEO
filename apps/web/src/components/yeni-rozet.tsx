import { Badge } from '@/components/ui/badge';
import { yeniMi } from '@/lib/yeni-rozet';

/** Sureli "Yeni" etiketi: bitis tarihinden sonra hicbir sey cizmez (lib/yeni-rozet.ts). */
export function YeniRozet({ bitis, title }: { bitis: string; title?: string }) {
  if (!yeniMi(bitis)) return null;
  return <Badge variant="default" className="text-label shrink-0" title={title}>Yeni</Badge>;
}
