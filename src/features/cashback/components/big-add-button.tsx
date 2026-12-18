import { Plus } from 'lucide-react'

/**
 * Tombol compact untuk membuka form tambah (keadaan awal form tersembunyi).
 * Klik -> form detail muncul.
 */
export function BigAddButton({
  title,
  description,
  onClick,
}: {
  title: string
  description?: string
  onClick: () => void
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className='flex w-full items-center gap-2.5 rounded-[4px] border border-dashed border-border bg-secondary/40 px-4 py-3 text-sm transition-colors hover:border-foreground hover:bg-secondary'
    >
      <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground'>
        <Plus className='size-3.5' />
      </span>
      <span className='font-bold tracking-tight'>{title}</span>
      {description && (
        <span className='truncate text-xs text-muted-foreground'>{description}</span>
      )}
    </button>
  )
}
