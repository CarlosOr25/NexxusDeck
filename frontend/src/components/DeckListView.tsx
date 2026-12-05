import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Trash2, Plus, Search, RefreshCw } from 'lucide-react';
import { Deck, formatVlmModelName } from '../types';
import { api } from '../services/api';

interface DeckListViewProps {
  decks: Deck[];
  loading: boolean;
  onSelectDeck: (id: string) => void;
  onDeleteDeck: (id: string, e: React.MouseEvent) => void;
  onOpenNewDeckModal: () => void;
}

function formatModelName(model?: string): string {
  return formatVlmModelName(model);
}

function formatDeckStatus(status: string): string {
  const map: Record<string, string> = {
    DRAFT: 'Borrador',
    PARSED: 'Importado',
    VLM_PROMPTING: 'Generando prompts',
    VLM_PROMPTED: 'Prompts listos',
    RENDERING: 'Renderizando',
    READY_FOR_REVIEW: 'En revisión',
    EXPORTED: 'Exportado',
  };
  return map[status] ?? status.replace(/_/g, ' ');
}

function getInitials(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'ND';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function splitDeckTitle(fullName: string): { title: string; subtitle: string | null } {
  const match = fullName.match(/^(.+?)\s*\((.+)\)\s*$/);
  if (match) {
    return { title: match[1].trim(), subtitle: match[2].trim() };
  }
  return { title: fullName, subtitle: null };
}

export const DeckListView: React.FC<DeckListViewProps> = ({
  decks,
  loading,
  onSelectDeck,
  onDeleteDeck,
  onOpenNewDeckModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [forgeStatus, setForgeStatus] = useState<{ online: boolean; apiEnabled?: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    api.checkForgeStatus()
      .then((res) => {
        if (active) setForgeStatus(res);
      })
      .catch(() => {
        if (active) setForgeStatus({ online: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const sortedDecks = useMemo(() => {
    return [...decks].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime(),
    );
  }, [decks]);

  const featuredDeck = sortedDecks[0] ?? null;

  const filteredArchive = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q ? sortedDecks : sortedDecks.slice(1);
    if (!q) return list;
    return list.filter((d) => d.name.toLowerCase().includes(q));
  }, [sortedDecks, searchQuery]);

  if (loading) {
    return (
      <div className="vault-wrap" style={{ textAlign: 'center', paddingTop: 100 }}>
        <RefreshCw size={28} className="spin" style={{ color: 'var(--accent)', marginBottom: 14 }} />
        <p style={{ color: 'var(--ivory-muted)', fontSize: 15 }}>Cargando bóveda de mazos...</p>
      </div>
    );
  }

  return (
    <div className="vault-wrap">
      {/* Top Header */}
      <header className="vault-topbar">
        <div>
          <h1 className="display-title">Bóveda de Mazos</h1>
          <p className="display-sub">
            Colección de proyectos de ilustración y empaquetado para Proxyshop
          </p>
        </div>

        <div className="topbar-actions">
          <div className="telemetry-pill">
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: forgeStatus?.apiEnabled
                  ? 'var(--ok)'
                  : forgeStatus?.online
                    ? 'var(--warn)'
                    : 'var(--danger)',
                flexShrink: 0,
              }}
            />
            <span>Forge SD</span>
            <strong>
              {forgeStatus?.apiEnabled
                ? 'Conectado'
                : forgeStatus?.online
                  ? 'Sin --api'
                  : 'Offline'}
            </strong>
          </div>

          <div className="telemetry-pill">
            <span>Mazos</span>
            <strong style={{ fontFamily: 'var(--font-mono)' }}>{decks.length}</strong>
          </div>

          <button type="button" onClick={onOpenNewDeckModal} className="btn btn-accent">
            <Plus size={16} strokeWidth={2.2} />
            <span>Nuevo Mazo</span>
          </button>
        </div>
      </header>

      {decks.length === 0 ? (
        <section
          className="ivory-panel"
          style={{
            maxWidth: 640,
            margin: '48px auto',
            padding: '44px 36px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 8,
              background: 'var(--ink-on-ivory)',
              color: 'var(--ivory-sheet)',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 18px',
            }}
          >
            <Layers size={24} />
          </div>
          <h2 className="folio-title" style={{ fontSize: 32 }}>
            Tu bóveda está vacía
          </h2>
          <p
            style={{
              color: 'var(--ink-on-ivory-muted)',
              fontSize: 14,
              maxWidth: '46ch',
              margin: '0 auto 24px',
            }}
          >
            Importa tu primer mazo desde Moxfield o pega tu decklist. NexusDeck sincronizará
            Scryfall, generará prompts Danbooru con Gemini y renderizará en Forge SD.
          </p>
          <button type="button" onClick={onOpenNewDeckModal} className="btn btn-accent">
            <Plus size={16} />
            <span>Importar Primer Mazo</span>
          </button>
        </section>
      ) : (
        <>
          {/* Featured Active Deck Folio (30% Marfil Antiguo) */}
          {featuredDeck && (() => {
            const { title, subtitle } = splitDeckTitle(featuredDeck.name);
            const cardCount = featuredDeck._count?.cards ?? 0;
            const isActiveJob =
              featuredDeck.status === 'RENDERING' || featuredDeck.status === 'VLM_PROMPTING';
            return (
              <section className="vault-folio" aria-label="Mazo reciente">
                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 12.5,
                      color: 'var(--ink-on-ivory-muted)',
                      marginBottom: 12,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 10px',
                        borderRadius: 4,
                        background: 'var(--ink-on-ivory)',
                        color: 'var(--ivory-sheet)',
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: isActiveJob ? 'var(--accent)' : 'var(--ok)',
                        }}
                      />
                      {formatDeckStatus(featuredDeck.status)}
                    </span>
                    <span>
                      Actualizado el{' '}
                      {new Date(featuredDeck.updatedAt || featuredDeck.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <h2 className="folio-title">
                    {title}
                    {subtitle ? ` — ${subtitle}` : ''}
                  </h2>

                  <p
                    style={{
                      color: 'var(--ink-on-ivory-muted)',
                      fontSize: 13.5,
                      maxWidth: '50ch',
                      marginBottom: 22,
                    }}
                  >
                    Proyecto activo con{' '}
                    <strong style={{ color: 'var(--ink-on-ivory)', fontFamily: 'var(--font-mono)' }}>
                      {cardCount}
                    </strong>{' '}
                    cartas registradas · Motor VLM:{' '}
                    <strong style={{ color: 'var(--ink-on-ivory)' }}>
                      {formatModelName(featuredDeck.vlmModel)}
                    </strong>
                    .
                  </p>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => onSelectDeck(featuredDeck.id)}
                      className="btn btn-piano"
                    >
                      Abrir Estudio del Mazo
                    </button>
                    <button
                      type="button"
                      onClick={(e) => onDeleteDeck(featuredDeck.id, e)}
                      className="btn btn-ivory-outline"
                      title="Eliminar mazo"
                    >
                      <Trash2 size={14} />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>

                {/* Visual Editorial Summary Cards */}
                <div className="folio-art-fan">
                  {[
                    { label: 'Cartas', value: String(cardCount), sub: 'En el mazo', bg: 'linear-gradient(160deg, #322136 0%, #0E0D11 100%)' },
                    { label: 'Motor', value: formatModelName(featuredDeck.vlmModel).replace('Gemini ', ''), sub: 'Gemini VLM', bg: 'linear-gradient(160deg, #1E2C24 0%, #0D100F 100%)' },
                    { label: 'Estado', value: formatDeckStatus(featuredDeck.status), sub: 'Pipeline', bg: 'linear-gradient(160deg, #2D251C 0%, #0F0E0D 100%)' },
                  ].map((item, i) => (
                    <div
                      key={i}
                      onClick={() => onSelectDeck(featuredDeck.id)}
                      style={{
                        aspectRatio: '2.5 / 3.5',
                        borderRadius: 6,
                        background: item.bg,
                        padding: 14,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        color: 'var(--ivory-ink)',
                        position: 'relative',
                        cursor: 'pointer',
                        boxShadow: '0 12px 24px rgba(10, 10, 12, 0.28)',
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          inset: 7,
                          border: '1px solid rgba(234, 224, 200, 0.16)',
                          borderRadius: 3,
                          pointerEvents: 'none',
                        }}
                      />
                      <span style={{ fontSize: 11, color: 'var(--ivory-muted)' }}>{item.label}</span>
                      <div>
                        <div
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontSize: 22,
                            fontWeight: 700,
                            lineHeight: 1.1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.value}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ivory-muted)', marginTop: 3 }}>
                          {item.sub}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })()}

          {/* Archive Ledger */}
          <section>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                marginBottom: 16,
              }}
            >
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 28,
                  fontWeight: 600,
                  color: 'var(--ivory-ink)',
                }}
              >
                Archivo de Mazos
              </h2>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  background: 'var(--piano-1)',
                  border: '1px solid var(--piano-line)',
                  borderRadius: 6,
                  padding: '0 12px',
                  height: 38,
                  width: 'min(100%, 280px)',
                }}
              >
                <Search size={14} color="var(--ivory-muted)" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar mazo o comandante..."
                  style={{
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: 'var(--ivory-ink)',
                    fontSize: 13,
                    width: '100%',
                  }}
                />
              </div>
            </div>

            {filteredArchive.length === 0 ? (
              <div
                style={{
                  padding: '32px 20px',
                  textAlign: 'center',
                  color: 'var(--ivory-muted)',
                  borderTop: '1px solid var(--piano-line)',
                }}
              >
                {searchQuery
                  ? `No se encontraron mazos que coincidan con "${searchQuery}".`
                  : 'No hay otros mazos en el archivo.'}
              </div>
            ) : (
              <div className="ledger-list">
                <div className="ledger-row head">
                  <span>Mazo y Comandante</span>
                  <span>Estado</span>
                  <span>Cartas</span>
                  <span className="ledger-col-model">Modelo VLM</span>
                  <span style={{ textAlign: 'right' }}>Acciones</span>
                </div>

                {filteredArchive.map((deck) => {
                  const { title, subtitle } = splitDeckTitle(deck.name);
                  const cardCount = deck._count?.cards ?? 0;
                  const isWorking =
                    deck.status === 'RENDERING' || deck.status === 'VLM_PROMPTING';
                  return (
                    <div
                      key={deck.id}
                      className="ledger-row"
                      onClick={() => onSelectDeck(deck.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                        <div
                          style={{
                            width: 36,
                            height: 48,
                            borderRadius: 4,
                            background: 'var(--piano-2)',
                            border: '1px solid var(--piano-line-strong)',
                            flexShrink: 0,
                            display: 'grid',
                            placeItems: 'center',
                            fontFamily: 'var(--font-display)',
                            fontSize: 15,
                            fontWeight: 700,
                            color: 'var(--ivory-sheet)',
                          }}
                        >
                          {getInitials(title)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontSize: 20,
                              fontWeight: 600,
                              lineHeight: 1.15,
                              color: 'var(--ivory-ink)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {title}
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              color: 'var(--ivory-muted)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {subtitle ?? new Date(deck.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 7,
                            fontSize: 12.5,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              background: isWorking
                                ? 'var(--accent)'
                                : deck.status === 'EXPORTED'
                                  ? 'var(--ivory-sheet)'
                                  : 'var(--ivory-muted)',
                            }}
                          />
                          {formatDeckStatus(deck.status)}
                        </span>
                      </div>

                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12.5,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {cardCount} cartas
                      </div>

                      <div
                        className="ledger-col-model"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12,
                          color: 'var(--ivory-muted)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatModelName(deck.vlmModel)}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button
                          type="button"
                          onClick={(e) => onDeleteDeck(deck.id, e)}
                          title="Eliminar mazo"
                          className="btn btn-danger-ghost btn-sm"
                          style={{ padding: '0 9px' }}
                        >
                          <Trash2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectDeck(deck.id);
                          }}
                          className="btn btn-secondary btn-sm"
                        >
                          Abrir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
