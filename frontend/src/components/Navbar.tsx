import React, { useEffect, useState } from 'react';
import { Sparkles, Layers, PlusCircle, Server, Zap, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

interface NavbarProps {
  currentView: 'decks' | 'detail';
  activeDeckName?: string;
  onNavigateHome: () => void;
  onOpenNewDeckModal: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  activeDeckName,
  onNavigateHome,
  onOpenNewDeckModal,
}) => {
  const [forgeStatus, setForgeStatus] = useState<{
    online: boolean;
    apiEnabled?: boolean;
    message?: string;
  } | null>(null);
  const [checkingForge, setCheckingForge] = useState(false);

  const checkForge = async () => {
    setCheckingForge(true);
    const res = await api.checkForgeStatus();
    setForgeStatus(res);
    setCheckingForge(false);
  };

  useEffect(() => {
    checkForge();
    const interval = setInterval(checkForge, 15000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header style={{
      borderBottom: '1px solid var(--border-subtle)',
      background: 'rgba(11, 15, 25, 0.85)',
      backdropFilter: 'blur(16px)',
      position: 'sticky',
      top: 0,
      zIndex: 100,
      padding: '12px 24px',
    }}>
      <div style={{
        maxWidth: 1440,
        margin: '0 auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            onClick={onNavigateHome}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <div style={{
              width: 38,
              height: 38,
              borderRadius: 'var(--radius-md)',
              background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: 'var(--shadow-glow-purple)',
            }}>
              <Sparkles size={20} color="#fff" />
            </div>
            <div>
              <span style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                Nexxus<span style={{ color: 'var(--accent-cyan)' }}>Deck</span>
              </span>
              <span style={{
                display: 'block',
                fontSize: '0.68rem',
                color: 'var(--text-dim)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                fontWeight: 700,
              }}>
                MTG Proxy Automation Studio
              </span>
            </div>
          </div>

          {/* Breadcrumb if in deck view */}
          {currentView === 'detail' && activeDeckName && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 16, color: 'var(--text-muted)' }}>
              <span>/</span>
              <span style={{ color: 'var(--text-main)', fontWeight: 600, fontSize: '0.95rem' }}>
                {activeDeckName}
              </span>
            </div>
          )}
        </div>

        {/* Status Indicators & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* Gemini Ready Badge */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            background: 'rgba(139, 92, 246, 0.12)',
            border: '1px solid rgba(139, 92, 246, 0.25)',
            borderRadius: 'var(--radius-full)',
            fontSize: '0.78rem',
            fontWeight: 600,
            color: '#c4b5fd',
          }}>
            <Zap size={14} color="#a78bfa" />
            <span>Gemini 3.6 Flash</span>
          </div>

          {/* Forge SD Status Badge */}
          <div
            onClick={checkForge}
            title={
              forgeStatus?.apiEnabled
                ? 'Forge SD conectado y listo con API activa'
                : forgeStatus?.online
                ? 'Forge está abierto pero sin el argumento --api. Reinicia Forge con: ./webui.sh --api'
                : 'Forge SD desconectado. Inicia Forge en 127.0.0.1:7860 con --api'
            }
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              background: forgeStatus?.apiEnabled
                ? 'rgba(16, 185, 129, 0.12)'
                : forgeStatus?.online
                ? 'rgba(245, 158, 11, 0.15)'
                : 'rgba(244, 63, 94, 0.12)',
              border: `1px solid ${
                forgeStatus?.apiEnabled
                  ? 'rgba(16, 185, 129, 0.3)'
                  : forgeStatus?.online
                  ? 'rgba(245, 158, 11, 0.4)'
                  : 'rgba(244, 63, 94, 0.3)'
              }`,
              borderRadius: 'var(--radius-full)',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: forgeStatus?.apiEnabled
                ? '#6ee7b7'
                : forgeStatus?.online
                ? '#fcd34d'
                : '#fda4af',
              cursor: 'pointer',
            }}
          >
            <span style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: forgeStatus?.apiEnabled
                ? '#10b981'
                : forgeStatus?.online
                ? '#f59e0b'
                : '#f43f5e',
              boxShadow: forgeStatus?.apiEnabled
                ? '0 0 8px #10b981'
                : forgeStatus?.online
                ? '0 0 8px #f59e0b'
                : '0 0 8px #f43f5e',
            }} />
            <Server size={14} />
            <span>
              {forgeStatus?.apiEnabled
                ? 'Forge Conectado'
                : forgeStatus?.online
                ? 'Forge (Falta --api)'
                : 'Forge Offline'}
            </span>
            <RefreshCw size={12} style={{ animation: checkingForge ? 'spin 1s linear infinite' : 'none', opacity: 0.6 }} />
          </div>

          {/* Nav buttons */}
          <button
            onClick={onNavigateHome}
            className={`btn btn-secondary ${currentView === 'decks' ? 'active' : ''}`}
            style={{ padding: '8px 14px', fontSize: '0.86rem' }}
          >
            <Layers size={16} />
            <span>Mis Mazos</span>
          </button>

          <button
            onClick={onOpenNewDeckModal}
            className="btn btn-primary"
            style={{ padding: '8px 16px', fontSize: '0.86rem' }}
          >
            <PlusCircle size={16} />
            <span>+ Nuevo Mazo</span>
          </button>
        </div>
      </div>
    </header>
  );
};
