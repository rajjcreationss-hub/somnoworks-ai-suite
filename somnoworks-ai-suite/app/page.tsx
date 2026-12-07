export default function Home() {
  return (
    <main style={{ padding: "2rem", fontFamily: "sans-serif" }}>
      <h1>SomnoWorks AI Suite</h1>
      <p>Physician Impression Generator — API running.</p>
      <ul>
        <li><code>POST /api/process-patient</code> — Process sleep study PDFs</li>
        <li><code>GET /api/health</code> — Health check</li>
      </ul>
    </main>
  );
}
