import React, { useState } from 'react';
import { X, Wand2, Sparkles, BookOpen, Layers, Settings2, Sliders, ChevronDown, ChevronUp } from 'lucide-react';
import { VlmModel, CreateDeckPayload } from '../types';

interface DeckCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateDeckPayload) => Promise<void>;
}

const THEME_PRESETS = [
  {
    name: 'Arabian Belly Dancers',
    prompt: 'You are an MTG Danbooru prompt generator. Style: arabian belly dancer, harem outfit, ornate gold jewelry, vibrant atmospheric lighting, (cowboy shot:1.2), 1girl, solo. Generate descriptive tags for action, angle, expressions and lighting matching this theme. Avoid watermark, text, signature.',
  },
  {
    name: 'Anime Cyberpunk',
    prompt: 'You are an MTG Danbooru prompt generator. Style: anime cyberpunk aesthetic, neon lights, futuristic armor accents, glowing circuit lines, (cowboy shot:1.2), dynamic pose. Generate high quality anime Danbooru tags. Avoid watermark, text, signature, low quality.',
  },
  {
    name: 'Gothic Vampire',
    prompt: 'You are an MTG Danbooru prompt generator. Style: gothic vampire dark fantasy, victorian lace, dark crimson and black palette, moonlight, (cowboy shot:1.2), pale skin, fangs, mysterious expression. Generate atmospheric Danbooru tags.',
  },
  {
    name: 'Aquatic Merfolk',
    prompt: 'You are an MTG Danbooru prompt generator. Style: ethereal aquatic fantasy, ocean background, blue skin, fin ears, scaled legs, glowing coral, underwater lighting, (cowboy shot:1.2). Avoid fish tail (maintain legs for cowboy shot).',
  },
];

export const DeckCreatorModal: React.FC<DeckCreatorModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [vlmMasterPrompt, setVlmMasterPrompt] = useState(THEME_PRESETS[0].prompt);
  const [vlmModel, setVlmModel] = useState<VlmModel>('GEMINI_3_6_FLASH');
  const [rawDecklist, setRawDecklist] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAdvancedForge, setShowAdvancedForge] = useState(false);

  // Forge Settings
  const [steps, setSteps] = useState(28);
  const [cfgScale, setCfgScale] = useState(6.0);
  const [samplerName, setSamplerName] = useState('Euler a');
  const [checkpoint, setCheckpoint] = useState('illustriousXL_v01.safetensors');
  const [adetailerFace, setAdetailerFace] = useState(true);
  const [adetailerHand, setAdetailerHand] = useState(true);

  if (!isOpen) return null;

  const lineCount = rawDecklist
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith('//')).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !rawDecklist.trim() || !vlmMasterPrompt.trim()) return;

    setLoading(true);
    try {
      await onSubmit({
        name: name.trim(),
        vlmMasterPrompt: vlmMasterPrompt.trim(),
        vlmModel,
        rawDecklist: rawDecklist.trim(),
        forgeConfig: {
          steps,
          cfg_scale: cfgScale,
          sampler_name: samplerName,
          checkpoint,
          width: 832,
          height: 1216,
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
    } catch (err: unknown) {
      alert((err as Error).message || 'Error al crear el mazo');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 780,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.75), 0 0 32px rgba(139, 92, 246, 0.2)',
          border: '1px solid var(--border-bright)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32,
              height: 32,
              borderRadius: 'var(--radius-md)',
              background: 'rgba(139, 92, 246, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Wand2 size={18} color="var(--accent-primary)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Crear Nuevo Mazo</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Importa tu lista de Moxfield y define las directivas maestras del VLM
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Deck Name & Gemini Model */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
                Nombre del Mazo *
              </label>
              <input
                type="text"
                required
                placeholder="ej: Arabian Nights Sultanas Commander"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  outline: 'none',
                  fontSize: '0.92rem',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
                Modelo VLM Gemini
              </label>
              <select
                value={vlmModel}
                onChange={(e) => setVlmModel(e.target.value as VlmModel)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  outline: 'none',
                  fontSize: '0.88rem',
                }}
              >
                <option value="GEMINI_3_6_FLASH">Gemini 3.6 Flash (Recomendado)</option>
                <option value="GEMINI_3_5_FLASH_LITE">Gemini 3.5 Flash Lite</option>
                <option value="GEMINI_3_1_PRO">Gemini 3.1 Pro (Complejo)</option>
              </select>
            </div>
          </div>

          {/* VLM Master Prompt */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Prompt Maestro VLM (System Instructions) *
              </label>
              {/* Presets dropdown */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Plantilla rápida:</span>
                {THEME_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setVlmMasterPrompt(p.prompt)}
                    style={{
                      padding: '2px 8px',
                      background: 'rgba(139, 92, 246, 0.15)',
                      border: '1px solid rgba(139, 92, 246, 0.3)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.72rem',
                      color: '#c4b5fd',
                      cursor: 'pointer',
                    }}
                  >
                    {p.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              required
              rows={4}
              value={vlmMasterPrompt}
              onChange={(e) => setVlmMasterPrompt(e.target.value)}
              placeholder="Escribe todas tus directivas temáticas, encuadre (cowboy shot), estilo y tags Danbooru..."
              style={{
                width: '100%',
                padding: '12px 14px',
                background: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                outline: 'none',
                fontSize: '0.86rem',
                lineHeight: 1.5,
                resize: 'vertical',
                fontFamily: 'var(--font-mono)',
              }}
            />
          </div>

          {/* Moxfield Decklist */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Lista de Cartas (Formato Moxfield) *
              </label>
              <span style={{ fontSize: '0.76rem', color: lineCount > 0 ? 'var(--accent-cyan)' : 'var(--text-dim)', fontWeight: 600 }}>
                {lineCount > 0 ? `~${lineCount} cartas detectadas` : 'Pega el texto aquí'}
              </span>
            </div>
            <textarea
              required
              rows={6}
              value={rawDecklist}
              onChange={(e) => setRawDecklist(e.target.value)}
              placeholder={"1 Sol Ring\n1 Delver of Secrets // Insectile Aberration\n4 Island\nTokens:\n1 Treasure Token"}
              style={{
                width: '100%',
                padding: '12px 14px',
                background: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                outline: 'none',
                fontSize: '0.86rem',
                lineHeight: 1.5,
                resize: 'vertical',
                fontFamily: 'var(--font-mono)',
              }}
            />
          </div>

          {/* Advanced Forge Settings Accordion */}
          <div style={{
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(26, 34, 54, 0.4)',
            overflow: 'hidden',
          }}>
            <button
              type="button"
              onClick={() => setShowAdvancedForge(!showAdvancedForge)}
              style={{
                width: '100%',
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--text-main)',
                fontSize: '0.86rem',
                fontWeight: 600,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Settings2 size={16} color="var(--accent-cyan)" />
                <span>Parámetros de Forge SD (Illustrious-XL / ADetailer)</span>
              </div>
              {showAdvancedForge ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showAdvancedForge && (
              <div style={{ padding: '0 16px 16px 16px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                    Steps ({steps})
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={60}
                    value={steps}
                    onChange={(e) => setSteps(parseInt(e.target.value, 10))}
                    style={{ width: '100%', padding: '6px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                    CFG Scale ({cfgScale})
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={15}
                    value={cfgScale}
                    onChange={(e) => setCfgScale(parseFloat(e.target.value))}
                    style={{ width: '100%', padding: '6px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                    Sampler
                  </label>
                  <input
                    type="text"
                    value={samplerName}
                    onChange={(e) => setSamplerName(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
                  />
                </div>
                <div style={{ gridColumn: 'span 3', display: 'flex', gap: 16 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={adetailerFace}
                      onChange={(e) => setAdetailerFace(e.target.checked)}
                    />
                    <span>ADetailer Rostro (face_yolov8n.pt)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={adetailerHand}
                      onChange={(e) => setAdetailerHand(e.target.checked)}
                    />
                    <span>ADetailer Manos (hand_yolov8n.pt)</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 8 }}>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="btn btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
            >
              {loading ? (
                <>
                  <Sparkles size={16} className="spin" />
                  <span>Parseando y consultando Scryfall...</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>Crear Mazo e Importar ({lineCount} cartas)</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
