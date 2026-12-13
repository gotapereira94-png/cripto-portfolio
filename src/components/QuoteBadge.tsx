import type { PriceQuote } from '@/lib/finance/portfolio'
import { ago } from '@/lib/format'
import { Badge } from './ui'

export function QuoteBadge({ quote }: { quote: PriceQuote | null | undefined }) {
  if (!quote) return <Badge tone="down">sem cotação</Badge>
  if (quote.source === 'api' && !quote.stale) return <Badge tone="up" className="opacity-80">ao vivo</Badge>
  if (quote.source === 'manual') return <Badge tone="warn" className="whitespace-nowrap">manual · {ago(quote.updatedAt)}</Badge>
  return <Badge tone="warn" className="whitespace-nowrap">desatualizada · {ago(quote.updatedAt)}</Badge>
}
