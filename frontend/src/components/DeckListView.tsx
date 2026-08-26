import React from 'react';
import { Layers, Trash2, ArrowRight, Clock, Sparkles, PlusCircle } from 'lucide-react';
import { Deck } from '../types';

interface DeckListViewProps {
  decks: Deck[];
  loading: boolean;
  onSelectDeck: (id: string) => void;
  onDeleteDeck: (id: string, e: React.MouseEvent) => void;
  onOpenNewDeckModal: () => void;
}

export const DeckListView: React.FC<DeckListViewProps> = ({
  decks,
  loading,
  onSelectDeck,
  onDeleteDeck,
  onOpenNewDeckModal,
}) => {
  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '80px 20px', color: 'var(--text-muted)' }}>
        <Sparkles size={32} className="spin" style={{ color: 'var(--accent-primary)', marginBottom: 16 }} />
        <p style={{ fontSize: '1.1rem', fontWeight: 600 }}>Cargando tus mazos...</p>
      </div>
    );
  }

  if (decks.length === 0) {
    return (
      <div style={{
        maxWidth: 600,
        margin: '80px auto',
        textAlign: 'center',
        padding: '48px 32px',
        border: '1px dashed var(--border-bright)',
        borderRadius: 'var(--radius-lg)',
        background: 'rgba(26, 34, 54, 0.4)',
      }}>
        <div style={{
          width: 56,
          height: 56,
          borderRadius: 'var(--radius-lg)',
          background: 'rgba(139, 92, 246, 0.15)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px auto',
        }}>
          <Layers size={28} color="var(--accent-primary)" />
        </div>
        <h3 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: 8 }}>
          No tienes ningún mazo creado aún
        </h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', marginBottom: 24, lineHeight: 1.5 }}>
          Comienza importando una lista de cartas de Moxfield. NexxusDeck se encargará de consultar Scryfall, generar los prompts Danbooru con Gemini y enviar las tareas a Forge SD.
        </p>
        <button
          onClick={onOpenNewDeckModal}
          className="btn btn-primary"
          style={{ padding: '12px 24px', fontSize: '0.98rem' }}
        >
          <PlusCircle size={18} />
          <span>Crear mi primer Mazo</span>
        </button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', padding: '32px 24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 4 }}>
            Mis Mazos de Proxies
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            Gestiona tus proyectos de generación y exportación para Proxyshop
          </p>
        </div>
        <button
          onClick={onOpenNewDeckModal}
          className="btn btn-primary"
        >
          <PlusCircle size={18} />
          <span>+ Importar Nuevo Mazo</span>
        </button>
      </div>

      {/* Grid of Decks */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
        gap: 20,
      }}>
        {decks.map((deck) => {
          const cardCount = deck._count?.cards ?? 0;
          return (
            <div
              key={deck.id}
              onClick={() => onSelectDeck(deck.id)}
              className="glass-panel"
              style={{
                padding: 24,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-3px)';
                e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.borderColor = 'var(--border-subtle)';
              }}
            >
              <div>
                {/* Top status & date */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span className={`status-pill status-${deck.status}`}>
                    {deck.status.replace('_', ' ')}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                    <Clock size={12} />
                    <span>{new Date(deck.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                {/* Deck Title */}
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: 8, color: 'var(--text-main)' }}>
                  {deck.name}
                </h3>

                {/* Master prompt snippet */}
                <p style={{
                  fontSize: '0.82rem',
                  color: 'var(--text-muted)',
                  lineHeight: 1.4,
                  marginBottom: 16,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}>
                  {deck.vlmMasterPrompt}
                </p>
              </div>

              {/* Bottom stats & delete button */}
              <div style={{
                paddingTop: 16,
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{
                    padding: '4px 10px',
                    background: 'rgba(6, 182, 212, 0.15)',
                    border: '1px solid rgba(6, 182, 212, 0.3)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: '#67e8f9',
                  }}>
                    {cardCount} Cartas
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                    {deck.vlmModel.replace('_', ' ')}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={(e) => onDeleteDeck(deck.id, e)}
                    title="Eliminar mazo"
                    className="btn btn-danger btn-sm"
                    style={{ padding: '6px 8px' }}
                  >
                    <Trash2 size={14} />
                  </button>

                  <button
                    type="button"
                    className="btn btn-cyan btn-sm"
                  >
                    <span>Abrir</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
