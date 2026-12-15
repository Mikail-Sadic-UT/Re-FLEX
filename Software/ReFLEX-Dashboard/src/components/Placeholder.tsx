export default function Placeholder({ title }: { title: string }) {
  return (
    <section className="panel placeholder">
      <h2>{title}</h2>
      <p>Coming soon.</p>
    </section>
  );
}
