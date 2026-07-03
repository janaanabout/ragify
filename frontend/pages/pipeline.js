import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';

const RagStudio = dynamic(() => import('../components/RagStudio'), { ssr: false });

export default function Pipeline() {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const t = typeof window !== 'undefined' ? localStorage.getItem('rag_token') : null;
    if (!t) {
      setUser(null);
      setStatus('');
      return;
    }
    (async () => {
      setStatus('Loading company...');
      try {
        const res = await fetch('http://localhost:8000/auth/me', {
          headers: { Authorization: 'Bearer ' + t },
        });
        if (res.status !== 200) {
          setUser(null);
          setStatus('Session expired — please login again.');
          return;
        }
        const data = await res.json();
        setUser(data);
        setStatus('');
      } catch (err) {
        setUser(null);
        setStatus('Error: ' + err.message);
      }
    })();
  }, []);

  const token = typeof window !== 'undefined' ? localStorage.getItem('rag_token') : null;

  return (
    <div className="pipeline-shell pipeline-shell-wide">
      <div className="pipeline-nav">
        <Link href="/" style={{ fontWeight: 600, color: 'var(--text)' }}>
          RAG Studio
        </Link>
        <nav>
          <Link href="/">Studio</Link>
          <Link href="/login">Login</Link>
        </nav>
      </div>

      <header className="pipeline-hero">
        <h1>Company pipeline</h1>
        <p>
          Same studio as the home page, with your account context. All steps — upload, parameters, save, and chat — are
          on this page.
        </p>
      </header>

      {status ? (
        <div className={`status-banner ${status.includes('Loading') ? 'info' : 'error'}`}>{status}</div>
      ) : null}

      {!user ? (
        <div className="status-banner info" style={{ marginBottom: '1rem' }}>
          Not signed in — <Link href="/login">Login</Link> or continue on the <Link href="/">main studio</Link>.
        </div>
      ) : null}

      <RagStudio token={token} userEmail={user?.email} companyName={user?.company} />
    </div>
  );
}
