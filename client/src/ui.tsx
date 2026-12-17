import { useEffect, useState } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { money } from './format'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title
  }, [title])
}

export function Brand({ href = '#/' }: { href?: string }) {
  return (
    <a className="brand" href={href}>
      <span className="mark" aria-hidden="true">AS</span>
      <span className="brand-text">
        <strong>Amigo Secreto</strong>
        <em>Esta Navidad</em>
      </span>
    </a>
  )
}

export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  return <div className={`banner ${tone}`} role="status">{children}</div>
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger'
  small?: boolean
}

export function Button({ kind = 'primary', small, className = '', children, ...props }: ButtonProps) {
  return (
    <button className={`btn ${kind} ${small ? 'small' : ''} ${className}`.trim()} {...props}>
      {children}
    </button>
  )
}

export function CopyButton({ value, label = 'Copiar enlace' }: { value: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'show'>('idle')
  return (
    <span className="copy">
      <Button
        type="button"
        kind="secondary"
        small
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setState('done')
            window.setTimeout(() => setState('idle'), 2000)
          } catch {
            setState('show')
          }
        }}
      >
        {state === 'done' ? 'Copiado' : label}
      </Button>
      {state === 'show' ? (
        <input className="copy-fallback" readOnly value={value} onFocus={(event) => event.currentTarget.select()} />
      ) : null}
    </span>
  )
}

export function BudgetMeter({
  sumCents,
  budgetCents,
  currency,
  pendingCents = 0,
  audience = 'self',
}: {
  sumCents: number
  budgetCents: number
  currency: string
  pendingCents?: number
  audience?: 'self' | 'santa'
}) {
  const extra = Math.max(0, pendingCents)
  const total = sumCents + extra
  const over = budgetCents > 0 && total > budgetCents
  const left = budgetCents - total
  const state = total <= 0 ? 'empty' : over ? 'over' : 'ok'
  const width = budgetCents > 0 ? Math.min(100, Math.round((total / budgetCents) * 100)) : 0
  const preview = extra > 0
  let sentence = 'Esta idea todavía está vacía.'
  if (total > 0 && over) {
    const gap = money(total - budgetCents, currency)
    if (audience === 'santa') sentence = `Esta idea se pasa por ${gap}.`
    else sentence = preview ? `Si lo sumas, te pasarías por ${gap}.` : `Te pasaste por ${gap}.`
  } else if (total > 0 && left === 0) {
    sentence = preview ? 'Si lo sumas, quedaría justo.' : 'Justo en el presupuesto. Ni un sol de más.'
  } else if (total > 0) {
    sentence = preview
      ? `Si lo sumas, quedaría en ${money(total, currency)}. Te quedarían ${money(left, currency)}.`
      : `Va bien. Quedan ${money(left, currency)}.`
  }

  return (
    <div className={`meter ${state}`} role="status" aria-live="polite">
      <div className="meter-top">
        <div>
          <div className="meter-kicker">{preview ? 'Con este regalo' : 'Esta opción suma'}</div>
          <div className="meter-sum">{money(total, currency)}</div>
        </div>
        <p className="meter-sentence">{sentence}</p>
      </div>
      <div className="meter-track" aria-hidden="true">
        <div className="meter-fill" style={{ width: `${width}%` }} />
      </div>
      <div className="meter-scale">
        <span>{money(0, currency)}</span>
        <span>Presupuesto {money(budgetCents, currency)}</span>
      </div>
      {preview && sumCents > 0 ? <p className="meter-now">Ahora mismo va en {money(sumCents, currency)}.</p> : null}
    </div>
  )
}

export function CoverNote({
  gapCents,
  currency,
  audience,
}: {
  gapCents: number
  currency: string
  audience: 'self' | 'santa'
}) {
  const extra = money(gapCents, currency)
  const message = `Si te gusta esta opción y se pasa por ${extra}, no te preocupes: yo pongo esa diferencia. Tú quédate en el presupuesto y elige con calma.`
  return (
    <blockquote className="cover-note">
      <span className="cover-kicker">{audience === 'santa' ? 'Un recado para ti' : 'Tu amigo secreto verá este recado'}</span>
      {message}
    </blockquote>
  )
}

export function GiftPhoto({ url, limited = false }: { url: string | null; limited?: boolean }) {
  const [broken, setBroken] = useState(false)
  const safe = !broken && url && /^https?:\/\//i.test(url) ? url : ''
  const picture = safe ? (
    <img className="photo" src={safe} alt="" onError={() => setBroken(true)} />
  ) : (
    <div className="photo empty" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="3" y="10" width="18" height="10" rx="1.5" />
        <path d="M3 14.5h18M12 10v10" />
        <path d="M12 10c-1.8-3.4-5.2-3.5-5.2-1.3C6.8 10.6 10 10 12 10c1.8-3.4 5.2-3.5 5.2-1.3C17.2 10.6 14 10 12 10z" />
      </svg>
    </div>
  )
  return (
    <div className="photo-block">
      <div className="photo-frame">
        {picture}
        {limited ? <span className="offer-ribbon">Oferta</span> : null}
      </div>
      {limited ? <p className="offer-caption">Oferta por tiempo limitado. No sé si seguirá a ese precio.</p> : null}
    </div>
  )
}

export function GiftGo({ url }: { url: string | null }) {
  if (!url) return null
  return <a className="btn secondary small" href={url} target="_blank" rel="noreferrer">Llévame al regalo</a>
}
