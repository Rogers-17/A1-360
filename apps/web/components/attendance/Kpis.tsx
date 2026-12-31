/** A row of figure tiles (canvas KPI cards). */
export function Kpis({ items, label }: { items: { label: string; value: string | number }[]; label: string }) {
  return (
    <section className="kpis" aria-label={label}>
      {items.map((k) => (
        <div key={k.label} className="card kpi">
          <span className="n">{k.value}</span>
          <span className="l">{k.label}</span>
        </div>
      ))}
    </section>
  );
}
