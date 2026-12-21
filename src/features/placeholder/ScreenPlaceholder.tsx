import type { NavItem } from '@/app/nav'

/** Stand-in until each screen is built (steps 2-4 of the build plan). Shows what the screen needs from the backend. */
export function ScreenPlaceholder({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <section className="max-w-2xl">
      <h1 className="mb-2 flex items-center gap-2 text-[24px] font-semibold"><Icon size={22} aria-hidden /> {item.label}</h1>
      <p className="mb-6 text-muted">{item.summary}</p>
      <div className="rounded-card border border-border bg-card p-4">
        <h2 className="mb-2 font-medium">Backend endpoints needed</h2>
        <ul className="list-inside list-disc text-muted">{item.endpoints.map((e) => <li key={e}><code>{e}</code></li>)}</ul>
      </div>
    </section>
  )
}
