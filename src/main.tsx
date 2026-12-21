import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

function RootWithSplash() {
  const [fading, setFading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 650);
    const doneTimer = window.setTimeout(() => setDone(true), 1050);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  return (
    <>
      <App />
      {!done && (
        <div
          aria-hidden={fading}
          className={`fixed inset-0 z-[100] bg-[#07090e] flex flex-col items-center justify-center transition-opacity duration-400 ${
            fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <img
            src="/logo.png"
            alt="Arcade Hub"
            className="w-28 h-28 sm:w-36 sm:h-36 rounded-3xl object-contain hub-logo-pulse"
            draggable={false}
          />
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<RootWithSplash />);
