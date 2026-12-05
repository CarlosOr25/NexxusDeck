import React, { useState } from 'react';
import {
  X,
  FileImage,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Check,
  AlertCircle,
} from 'lucide-react';
import { VlmModel, VLM_MODEL_OPTIONS, CreateDeckPayload, MoxfieldImportPreview } from '../types';
import { PngMetadataModal } from './PngMetadataModal';
import { ParsedSDMetadata } from '../utils/pngMetadata';
import { api } from '../services/api';

interface DeckCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateDeckPayload) => Promise<void>;
}

export const DeckCreatorModal: React.FC<DeckCreatorModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [vlmMasterPrompt, setVlmMasterPrompt] = useState('');
  const [vlmModel, setVlmModel] = useState<VlmModel>('GEMINI_4_HYDROGEN');
  const [importMode, setImportMode] = useState<'MOXFIELD_URL' | 'TEXT'>('MOXFIELD_URL');
  const [moxfieldUrl, setMoxfieldUrl] = useState('');
  const [isFetchingMoxfield, setIsFetchingMoxfield] = useState(false);
  const [moxfieldError, setMoxfieldError] = useState<string | null>(null);
  const [moxfieldPreview, setMoxfieldPreview] = useState<MoxfieldImportPreview | null>(null);
  const [rawDecklist, setRawDecklist] = useState('');
  const [tokensList, setTokensList] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAdvancedForge, setShowAdvancedForge] = useState(false);
  const [isPngModalOpen, setIsPngModalOpen] = useState(false);

  // Forge Settings
  const [steps, setSteps] = useState(28);
  const [cfgScale, setCfgScale] = useState(6.0);
  const [samplerName, setSamplerName] = useState('Euler a');
  const [checkpoint, setCheckpoint] = useState('illustriousXL_v01.safetensors');
  const [imagesPerCard, setImagesPerCard] = useState(1);
  const [negativePrompt, setNegativePrompt] = useState(
    'worst quality, low quality, bad anatomy, text, watermark, signature',
  );
  const [adetailerFace, setAdetailerFace] = useState(true);
  const [adetailerHand, setAdetailerHand] = useState(true);
  const [width, setWidth] = useState(896);
  const [height, setHeight] = useState(1152);
  const [scheduler, setScheduler] = useState('Automatic');
  const [hiresFix, setHiresFix] = useState<any>(undefined);
  const [adetailerTabs, setAdetailerTabs] = useState<any[]>([]);

  if (!isOpen) return null;

  const lineCount = rawDecklist
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith('//')).length;

  const handleFetchMoxfield = async () => {
    if (!moxfieldUrl.trim()) return;
    setIsFetchingMoxfield(true);
    setMoxfieldError(null);
    try {
      const data = await api.importMoxfieldDeck(moxfieldUrl.trim());
      setMoxfieldPreview(data);
      if (!name.trim() || name === 'Nuevo Mazo') {
        setName(data.name);
      }
      setRawDecklist(data.rawDecklist);
    } catch (err: any) {
      setMoxfieldError(
        err.message || 'No se pudo cargar el mazo de Moxfield. Verifica que la URL sea pública.',
      );
    } finally {
      setIsFetchingMoxfield(false);
    }
  };

  const handleApplyPngMetadata = (data: ParsedSDMetadata) => {
    if (data.negativePrompt) setNegativePrompt(data.negativePrompt);
    if (data.steps) setSteps(data.steps);
    if (data.cfgScale) setCfgScale(data.cfgScale);
    if (data.sampler) setSamplerName(data.sampler);
    if (data.scheduler) setScheduler(data.scheduler);
    if (data.width) setWidth(data.width);
    if (data.height) setHeight(data.height);
    if (data.model) setCheckpoint(data.model);
    if (data.hiresFix) setHiresFix(data.hiresFix);
    if (data.adetailerTabs && data.adetailerTabs.length > 0) setAdetailerTabs(data.adetailerTabs);
    if (data.adetailerFace !== undefined) setAdetailerFace(data.adetailerFace);
    if (data.adetailerHand !== undefined) setAdetailerHand(data.adetailerHand);
    setShowAdvancedForge(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !vlmMasterPrompt.trim()) return;
    if (importMode === 'MOXFIELD_URL' && !moxfieldUrl.trim() && !rawDecklist.trim()) {
      setMoxfieldError('Pega el enlace de Moxfield y presiona "Importar URL"');
      return;
    }
    if (importMode === 'TEXT' && !rawDecklist.trim()) return;

    setLoading(true);
    try {
      await onSubmit({
        name: name.trim(),
        vlmMasterPrompt: vlmMasterPrompt.trim(),
        vlmModel,
        moxfieldUrl:
          importMode === 'MOXFIELD_URL' && moxfieldUrl.trim() ? moxfieldUrl.trim() : undefined,
        rawDecklist: rawDecklist.trim() || undefined,
        tokensList: tokensList.trim() || undefined,
        forgeConfig: {
          steps,
          cfg_scale: cfgScale,
          sampler_name: samplerName,
          scheduler,
          checkpoint,
          imagesPerCard,
          negative_prompt: negativePrompt,
          width,
          height,
          hiresFix,
          adetailerTabs,
          adetailer_face: adetailerFace,
          adetailer_face_model: 'face_yolov8n.pt',
          adetailer_face_confidence: 0.3,
          adetailer_face_denoising_strength: 0.4,
          adetailer_hand: adetailerHand,
          adetailer_hand_model: 'hand_yolov8n.pt',
          adetailer_hand_denoising_strength: 0.4,
        },
      });
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="composer-split"
      >
        {/* Left: Negro Piano — Moxfield & Decklist */}
        <section className="composer-piano">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 32,
                  fontWeight: 700,
                  lineHeight: 1.05,
                }}
              >
                Nuevo Mazo
              </h2>
              <p style={{ fontSize: 13, color: 'var(--ivory-muted)', marginTop: 4 }}>
                Importa desde Moxfield o pega tu lista de cartas en formato estándar.
              </p>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              Nombre del proyecto *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Toxic Waifus (Ingris Stingerquill)"
              className="input-dark"
            />
          </div>

          {/* Mode Toggle */}
          <div
            style={{
              display: 'inline-flex',
              background: 'var(--piano-0)',
              border: '1px solid var(--piano-line)',
              borderRadius: 6,
              padding: 3,
              alignSelf: 'flex-start',
            }}
          >
            <button
              type="button"
              onClick={() => setImportMode('MOXFIELD_URL')}
              className="btn btn-sm"
              style={{
                background: importMode === 'MOXFIELD_URL' ? 'var(--ivory-sheet)' : 'transparent',
                color: importMode === 'MOXFIELD_URL' ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                border: 'none',
              }}
            >
              Enlace Moxfield
            </button>
            <button
              type="button"
              onClick={() => setImportMode('TEXT')}
              className="btn btn-sm"
              style={{
                background: importMode === 'TEXT' ? 'var(--ivory-sheet)' : 'transparent',
                color: importMode === 'TEXT' ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                border: 'none',
              }}
            >
              Lista de Texto
            </button>
          </div>

          {importMode === 'MOXFIELD_URL' && (
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                Enlace de Moxfield
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <input
                  type="url"
                  value={moxfieldUrl}
                  onChange={(e) => setMoxfieldUrl(e.target.value)}
                  placeholder="https://moxfield.com/decks/..."
                  className="input-dark"
                  style={{ flex: '1 1 200px' }}
                />
                <button
                  type="button"
                  onClick={handleFetchMoxfield}
                  disabled={isFetchingMoxfield || !moxfieldUrl.trim()}
                  className="btn btn-secondary"
                >
                  {isFetchingMoxfield ? <RefreshCw size={14} className="spin" /> : null}
                  <span>{isFetchingMoxfield ? 'Cargando...' : 'Importar URL'}</span>
                </button>
              </div>
              {moxfieldError && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 5,
                    background: 'var(--danger-soft)',
                    color: '#F2A3AC',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <AlertCircle size={14} />
                  <span>{moxfieldError}</span>
                </div>
              )}
              {moxfieldPreview && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 12px',
                    borderRadius: 5,
                    background: 'var(--ok-soft)',
                    color: '#8FD4B2',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Check size={14} />
                  <span>
                    Detectadas {moxfieldPreview.cardCount} cartas
                    {moxfieldPreview.commanders?.length
                      ? ` · Comandante: ${moxfieldPreview.commanders[0]}`
                      : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 600 }}>Lista de cartas (Decklist)</label>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ivory-muted)' }}>
                {lineCount} líneas
              </span>
            </div>
            <textarea
              rows={7}
              value={rawDecklist}
              onChange={(e) => setRawDecklist(e.target.value)}
              placeholder={'1 Ingris Stingerquill\n1 Arcane Signet\n1 Deadly Rollick'}
              className="textarea-dark"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              Tokens adicionales (opcional)
            </label>
            <textarea
              rows={2}
              value={tokensList}
              onChange={(e) => setTokensList(e.target.value)}
              placeholder={'1 Phyrexian Mite\n1 Treasure'}
              className="textarea-dark"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>
        </section>

        {/* Right: Marfil Antiguo — VLM Directive & Forge Config */}
        <section className="composer-ivory">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 28,
                fontWeight: 700,
                lineHeight: 1.08,
                color: 'var(--ink-on-ivory)',
              }}
            >
              Dirección Visual y Motor
            </h2>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                border: '1px solid rgba(20, 19, 17, 0.22)',
                background: 'transparent',
                color: 'var(--ink-on-ivory)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                Modelo Gemini (VLM)
              </label>
              <select
                value={vlmModel}
                onChange={(e) => setVlmModel(e.target.value as VlmModel)}
                className="select-ivory"
              >
                {VLM_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                Variantes
              </label>
              <select
                value={imagesPerCard}
                onChange={(e) => setImagesPerCard(parseInt(e.target.value, 10))}
                className="select-ivory"
              >
                <option value={1}>1 / carta</option>
                <option value={2}>2 / carta</option>
                <option value={3}>3 / carta</option>
                <option value={4}>4 / carta</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              System Directive (Prompt Maestro) *
            </label>
            <textarea
              rows={6}
              required
              value={vlmMasterPrompt}
              onChange={(e) => setVlmMasterPrompt(e.target.value)}
              placeholder="Escribe aquí las instrucciones maestras de estilo, composición y tags Danbooru..."
              className="textarea-ivory"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>

          {/* PNG Extractor Trigger */}
          <button
            type="button"
            onClick={() => setIsPngModalOpen(true)}
            style={{
              border: '1.5px dashed rgba(20, 19, 17, 0.32)',
              borderRadius: 6,
              padding: 14,
              background: 'rgba(20, 19, 17, 0.04)',
              cursor: 'pointer',
              textAlign: 'center',
              color: 'var(--ink-on-ivory)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
              <FileImage size={16} />
              <span>Extraer configuración Forge desde PNG</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-on-ivory-muted)', marginTop: 3 }}>
              Copia Steps ({steps}), CFG ({cfgScale}), Sampler ({samplerName}), Hires. Fix y ADetailer
            </div>
          </button>

          {/* Collapsible Advanced Forge */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedForge((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'none',
                border: 'none',
                color: 'var(--ink-on-ivory-muted)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {showAdvancedForge ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>Ajustes avanzados de Forge SD</span>
            </button>

            {showAdvancedForge && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)', marginBottom: 4 }}>Steps</label>
                  <input type="number" value={steps} onChange={(e) => setSteps(parseInt(e.target.value, 10) || 28)} className="input-ivory" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)', marginBottom: 4 }}>CFG Scale</label>
                  <input type="number" step="0.5" value={cfgScale} onChange={(e) => setCfgScale(parseFloat(e.target.value) || 6)} className="input-ivory" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)', marginBottom: 4 }}>Sampler</label>
                  <input type="text" value={samplerName} onChange={(e) => setSamplerName(e.target.value)} className="input-ivory" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)', marginBottom: 4 }}>Resolución</label>
                  <input type="text" value={`${width} × ${height}`} readOnly className="input-ivory" />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)', marginBottom: 4 }}>Negative Prompt</label>
                  <input type="text" value={negativePrompt} onChange={(e) => setNegativePrompt(e.target.value)} className="input-ivory" />
                </div>
              </div>
            )}
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, paddingTop: 12 }}>
            <button type="button" onClick={onClose} className="btn btn-ivory-outline">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim() || !vlmMasterPrompt.trim()}
              className="btn btn-accent"
            >
              {loading ? 'Importando...' : 'Crear Mazo'}
            </button>
          </div>
        </section>
      </form>

      <PngMetadataModal
        isOpen={isPngModalOpen}
        onClose={() => setIsPngModalOpen(false)}
        onApplyConfig={handleApplyPngMetadata}
      />
    </div>
  );
};
