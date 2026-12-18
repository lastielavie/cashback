import { cn } from '@/lib/utils'

type SectionEyebrowProps = {
  label: string
  meta?: string
  className?: string
}

/**
 * Editorial section eyebrow lockup:
 * 8px-wide Jazeera Orange (#fa9000) bar flush against a light-weight uppercase label.
 */
export function SectionEyebrow({ label, meta, className }: SectionEyebrowProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2',
        className
      )}
    >
      <div className='flex items-center gap-2.5'>
        <span aria-hidden='true' className='h-5 w-2 shrink-0 bg-brand-orange dark:bg-gold' />
        <h2 className='text-lg font-light tracking-wider text-muted-foreground uppercase sm:text-xl'>
          {label}
        </h2>
      </div>
      {meta ? <span className='text-xs text-muted-foreground'>{meta}</span> : null}
    </div>
  )
}
