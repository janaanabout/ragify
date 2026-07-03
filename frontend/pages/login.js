import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';

export default function Login(){
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const router = useRouter();

  const submit = async (e) => {
    e.preventDefault();
    setStatus('Logging in...');
    try{
      const res = await fetch('http://localhost:8000/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (data.token){
        localStorage.setItem('rag_token', data.token);
        setStatus('Logged in. Redirecting...');
        router.push('/pipeline');
      } else {
        setStatus(JSON.stringify(data));
      }
    } catch(err){
      setStatus('Error: ' + err.message);
    }
  }

  return (
    <div style={{ maxWidth: 600, margin: '40px auto', fontFamily: 'sans-serif' }}>
      <h1>Login</h1>
      <form onSubmit={submit} style={{ display: 'grid', gap: 8 }}>
        <input placeholder="Email" value={email} onChange={(e)=>setEmail(e.target.value)} />
        <input placeholder="Password" type="password" value={password} onChange={(e)=>setPassword(e.target.value)} />
        <button type="submit">Login</button>
      </form>
      <p>{status}</p>
      <p>No account? <Link href="/signup">Sign up</Link></p>
    </div>
  )
}
