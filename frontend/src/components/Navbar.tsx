import React, { useEffect, useState } from 'react';
import { Layers, Plus, Server, RefreshCw, LayoutGrid } from 'lucide-react';
import { api } from '../services/api';

interface NavbarProps {
  currentView: 'decks' | 'detail';
  activeDeckName?: string;
  activeModel?: string;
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
    try {
      const res = await api.checkForgeStatus();
      setForgeStatus(res);
    } catch {
      setForgeStatus({ online: false });
    } finally {
      setCheckingForge(false);
    }
  };

  useEffect(() => {
    checkForge();
    const interval = setInterval(checkForge, 15000);
    return () => clearInterval(interval);
  }, []);

  const forgeColor = forgeStatus?.apiEnabled
    ? 'var(--ok)'
    : forgeStatus?.online
      ? 'var(--warn)'
      : 'var(--danger)';

  const forgeTooltip = forgeStatus?.apiEnabled
    ? 'Forge SD conectado y listo con API activa (clic para comprobar)'
    : forgeStatus?.online
      ? 'Forge abierto sin --api. Reinicia con: ./webui.sh --api'
      : 'Forge SD desconectado (127.0.0.1:7860)';

  return (
    <aside className="atelier-rail" aria-label="Navegación principal">
      <div className="rail-top">
        <div
          className="brand-mark"
          onClick={onNavigateHome}
          title="NexusDeck — Bóveda de Mazos"
        >
          N
        </div>

        <nav className="rail-nav">
          <button
            type="button"
            className={`rail-btn ${currentView === 'decks' ? 'active' : ''}`}
            onClick={onNavigateHome}
            title="Bóveda de Mazos"
          >
            <Layers size={19} strokeWidth={1.6} />
          </button>

          {currentView === 'detail' && (
            <button
              type="button"
              className="rail-btn active"
              title={activeDeckName ? `Estudio: ${activeDeckName}` : 'Estudio Activo'}
            >
              <LayoutGrid size={19} strokeWidth={1.6} />
            </button>
          )}

          <button
            type="button"
            className="rail-btn"
            onClick={onOpenNewDeckModal}
            title="Nuevo Mazo"
          >
            <Plus size={19} strokeWidth={1.8} />
          </button>
        </nav>
      </div>

      <div className="rail-status-group">
        <button
          type="button"
          className="rail-status-btn"
          onClick={checkForge}
          title={forgeTooltip}
        >
          <span
            className="rail-status-dot"
            style={{ background: forgeColor }}
          />
          {checkingForge ? (
            <RefreshCw size={15} className="spin" />
          ) : (
            <Server size={16} strokeWidth={1.6} />
          )}
        </button>
      </div>
    </aside>
  );
};
