import { useState } from 'react';
import Link from 'next/link';

export default function Signup() {
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setStatus('Signing up...');
    try {
      const res = await fetch('http://localhost:8000/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company, email, password }) });
      const data = await res.json();
      setStatus(JSON.stringify(data));
    } catch (err) {
      setStatus('Error: ' + err.message);
    }
  };

  return (
    <div style={{ maxWidth: 600, margin: '40px auto', fontFamily: 'sans-serif' }}>
      <h1>Sign up — Create company account</h1>
      <form onSubmit={submit} style={{ display: 'grid', gap: 8 }}>
        <input placeholder="Company name" value={company} onChange={(e) => setCompany(e.target.value)} />
        <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit">Sign up</button>
      </form>
      <p>{status}</p>
      <p>Have an account? <Link href="/login">Login</Link></p>
    </div>
  );
}
