import { money } from '../format'
import { Brand, BudgetMeter, CoverNote, useTitle } from '../ui'

const BUDGET = 25000

export function Home() {
  useTitle('Amigo Secreto')
  return (
    <div className="home">
      <header className="top">
        <Brand />
      </header>
      <section className="hero">
        <div>
          <p className="eyebrow">Navidad entre los tuyos</p>
          <h1>El amigo secreto, sin enredos.</h1>
          <p className="lead">
            Cada quien deja lo que le haría ilusión y ve al momento si cabe en el presupuesto.
            En el sorteo, solo tú ves a quién te tocó.
          </p>
          <div className="hero-actions">
            <a className="btn primary" href="#/entrar">Inicia sesión</a>
            <a className="btn secondary" href="#/registro">Regístrate</a>
          </div>
        </div>
        <aside className="example" aria-label="Ejemplo de cómo se suman los regalos">
          <p className="eyebrow">Así se ve con {money(BUDGET, 'PEN')}</p>
          <article className="option">
            <div className="option-head">
              <span className="option-no">1</span>
              <h3>Opción 1 · la que más ilusión me hace</h3>
            </div>
            <div className="gift">
              <div className="photo empty" aria-hidden="true" />
              <div className="gift-body">
                <div className="gift-name">Audífonos</div>
                <div className="gift-price">{money(18000, 'PEN')}</div>
              </div>
            </div>
            <div className="gift">
              <div className="photo empty" aria-hidden="true" />
              <div className="gift-body">
                <div className="gift-name">Libro</div>
                <div className="gift-price">{money(3200, 'PEN')}</div>
              </div>
            </div>
            <BudgetMeter sumCents={21200} budgetCents={BUDGET} currency="PEN" />
          </article>
          <article className="option over">
            <div className="option-head">
              <span className="option-no">2</span>
              <h3>Opción 2 · por si acaso</h3>
            </div>
            <div className="gift">
              <div className="photo-block">
                <div className="photo-frame">
                  <div className="photo empty" aria-hidden="true" />
                  <span className="offer-ribbon">Oferta</span>
                </div>
                <p className="offer-caption">Oferta por tiempo limitado. No sé si seguirá a ese precio.</p>
              </div>
              <div className="gift-body">
                <div className="gift-name">Reloj</div>
                <div className="gift-price">{money(26000, 'PEN')}</div>
                <a className="btn secondary small" href="#/entrar">Llévame al regalo</a>
              </div>
            </div>
            <BudgetMeter sumCents={26000} budgetCents={BUDGET} currency="PEN" />
            <CoverNote gapCents={1000} currency="PEN" audience="self" />
          </article>
          <p className="field-hint">No son regalos de verdad. Así se siente cuando vas sumando.</p>
        </aside>
      </section>
      <section className="home-steps">
        <article>
          <span className="option-no">1</span>
          <strong>Invitas a los tuyos</strong>
          <p>Nombre y correo. Cuando inicien sesión, el sorteo aparece aquí.</p>
        </article>
        <article>
          <span className="option-no">2</span>
          <strong>Cada quien deja sus ideas</strong>
          <p>La primera puede ser un regalo o varios que se suman. La segunda es un plan B, por si esa no se consigue.</p>
        </article>
        <article>
          <span className="option-no">3</span>
          <strong>Se hace el sorteo</strong>
          <p>Cada persona ve solo a su amigo secreto y lo que pidió. El resto no se entera.</p>
        </article>
      </section>
      <section className="promise">
        <h2>Tu lista queda entre tú y quien te tocó.</h2>
        <p>Ni el grupo ni quien organiza ven a quién le regalas, ni lo que pediste. Si una idea se pasa del presupuesto, tu amigo secreto lee que tú pones la diferencia.</p>
      </section>
    </div>
  )
}
