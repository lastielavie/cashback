import { useRef } from 'react'
import { CalendarDays } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/**
 * Input tanggal dengan ikon kalender sendiri di kanan (indikator bawaan disembunyikan)
 * supaya tidak ada gap kosong antara nilai tanggal dan ikon kalendernya.
 */
export function DateInput({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)

  function openPicker() {
    const input = wrapRef.current?.querySelector<HTMLInputElement>('input[type="date"]')
    try {
      input?.showPicker()
    } catch {
      input?.focus()
    }
  }

  return (
    <div ref={wrapRef} className='relative'>
      <Input
        type='date'
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'pr-10 [&::-webkit-calendar-picker-indicator]:hidden',
          className
        )}
      />
      <button
        type='button'
        aria-label='Pilih tanggal'
        title='Pilih tanggal'
        onClick={openPicker}
        className='absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-muted-foreground transition-colors hover:text-foreground'
      >
        <CalendarDays className='size-4' />
      </button>
    </div>
  )
}
