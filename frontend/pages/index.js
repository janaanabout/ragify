import dynamic from 'next/dynamic';
import Link from 'next/link';

const RagStudio = dynamic(() => import('../components/RagStudio'), { ssr: false });

export default function Home() {
  return (
    <div className="pipeline-shell pipeline-shell-wide">
      <div className="pipeline-nav">
        <span style={{ fontWeight: 600, color: 'var(--text)' }}>RAGify</span>
      </div>

      <header className="pipeline-hero">
        <h1>Turn company documents into an AI assistant in minutes.</h1>

      </header>

      <RagStudio token={null} />
    </div>
  );
}
