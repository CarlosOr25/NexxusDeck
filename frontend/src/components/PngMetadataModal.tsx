import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Sparkles,
  Sliders,
  CheckCircle2,
  Copy,
  Check,
  FileImage,
  AlertCircle,
  Cpu,
} from 'lucide-react';
import { extractPngMetadata, parseSDParameters, ParsedSDMetadata } from '../utils/pngMetadata';
import { api } from '../services/api';

interface PngMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyConfig?: (extracted: ParsedSDMetadata) => void;
}

export const PngMetadataModal: React.FC<PngMetadataModalProps> = ({
  isOpen,
  onClose,
  onApplyConfig,
}) => {
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [parsedData, setParsedData] = useState<ParsedSDMetadata | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [sourceEngine, setSourceEngine] = useState<string>('Parser Local');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    if (!file.type.includes('png')) {
      setErrorMsg('Por favor selecciona una imagen en formato PNG generada por Stable Diffusion o Forge.');
      return;
    }

    setErrorMsg(null);
    const objectUrl = URL.createObjectURL(file);
    setImagePreview(objectUrl);

    try {
      // 1. Convertir a ArrayBuffer y Base64
      const buffer = await file.arrayBuffer();
      const rawText = extractPngMetadata(buffer);

      let parsed: ParsedSDMetadata | null = null;
      if (rawText) {
        parsed = parseSDParameters(rawText);
        setSourceEngine('Parser Local PNG');
      }

      // 2. Intentar consultar también el endpoint nativo de Forge SD si está disponible
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const forgeRes = await api.extractForgePngInfo(base64);
        if (forgeRes?.info) {
          const forgeParsed = parseSDParameters(forgeRes.info);
          parsed = {
            ...parsed,
            ...forgeParsed,
            raw: forgeRes.info,
          };
          setSourceEngine('Motor Nativo Forge SD');
        }
      } catch {
        // Si Forge no está corriendo, continuamos con el parser local
      }

      if (!parsed || (!parsed.prompt && !parsed.steps && !parsed.negativePrompt)) {
        setErrorMsg('No se encontraron metadatos de Stable Diffusion / Forge en este archivo PNG.');
        setParsedData(null);
        return;
      }

      setParsedData(parsed);
    } catch (err: any) {
      setErrorMsg(`Error al procesar el archivo: ${err.message}`);
      setParsedData(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleApply = () => {
    if (parsedData && onApplyConfig) {
      onApplyConfig(parsedData);
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="glass-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 860,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid var(--border-bright)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.8), 0 0 32px rgba(6, 182, 212, 0.15)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '18px 24px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--radius-md)',
              background: 'rgba(6, 182, 212, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-cyan)',
            }}>
              <FileImage size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                Lector de Metadatos PNG (PNG Info Oficial Forge SD)
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
                Extrae exactamente todos los parámetros que Stable Diffusion incrustó en la imagen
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

        {/* Body */}
        <div style={{ padding: 24, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed var(--border-bright)',
              borderRadius: 'var(--radius-lg)',
              padding: '24px 20px',
              textAlign: 'center',
              cursor: 'pointer',
              background: 'rgba(15, 23, 42, 0.5)',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-cyan)')}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border-bright)')}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/png"
              style={{ display: 'none' }}
            />
            <Upload size={32} color="var(--accent-cyan)" style={{ margin: '0 auto 8px auto' }} />
            <p style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-main)', marginBottom: 4 }}>
              Arrastra o haz clic para subir tu imagen PNG
            </p>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
              Lee parámetros de Forge, Automatic1111, Illustrious-XL y ComfyUI
            </p>
          </div>

          {errorMsg && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 16px',
              background: 'rgba(244, 63, 94, 0.1)',
              border: '1px solid rgba(244, 63, 94, 0.3)',
              borderRadius: 'var(--radius-md)',
              color: '#fda4af',
              fontSize: '0.84rem',
            }}>
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Results View */}
          {parsedData && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: imagePreview ? '240px 1fr' : '1fr',
              gap: 20,
              background: 'rgba(17, 24, 39, 0.8)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              padding: 20,
            }}>
              {/* Image Preview */}
              {imagePreview && (
                <div>
                  <div style={{
                    width: '100%',
                    aspectRatio: '832/1216',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    background: '#000',
                    border: '1px solid var(--border-subtle)',
                  }}>
                    <img
                      src={imagePreview}
                      alt="Metadata Preview"
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                    <span style={{ fontSize: '0.7rem', padding: '2px 8px', background: 'rgba(6, 182, 212, 0.15)', color: 'var(--accent-cyan)', borderRadius: 4, fontWeight: 600 }}>
                      ⚡ {sourceEngine}
                    </span>
                    {parsedData.model && (
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-main)', fontWeight: 600, textAlign: 'center', wordBreak: 'break-all' }}>
                        {parsedData.model} {parsedData.modelHash ? `[${parsedData.modelHash}]` : ''}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Parameters List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Prompt Explicación */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      Prompt Original de la Imagen
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(parsedData.prompt, 'prompt')}
                      style={{ background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      {copiedField === 'prompt' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      <span>{copiedField === 'prompt' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <div style={{
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: 'var(--text-dim)',
                    maxHeight: 70,
                    overflowY: 'auto',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.4,
                  }}>
                    {parsedData.prompt || '(Sin prompt de texto)'}
                  </div>
                  <div style={{
                    fontSize: '0.72rem',
                    color: '#67e8f9',
                    background: 'rgba(6, 182, 212, 0.08)',
                    border: '1px solid rgba(6, 182, 212, 0.2)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '6px 10px',
                    marginTop: 6,
                    lineHeight: 1.3,
                  }}>
                    ✨ <b>Nota de Reemplazo:</b> Al renderizar las cartas, este prompt estático será <b>reemplazado automáticamente</b> por el prompt Danbooru que Gemini genere para cada carta individual. Se conservará el <b>Negative Prompt</b> y toda la configuración técnica de abajo.
                  </div>
                </div>

                {/* Negative Prompt */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      Negative Prompt (Se aplicará a Forge SD)
                    </span>
                    {parsedData.negativePrompt && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(parsedData.negativePrompt, 'neg')}
                        style={{ background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        {copiedField === 'neg' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                        <span>{copiedField === 'neg' ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    )}
                  </div>
                  <div style={{
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: '#fda4af',
                    maxHeight: 70,
                    overflowY: 'auto',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.4,
                  }}>
                    {parsedData.negativePrompt || '(Sin negative prompt)'}
                  </div>
                </div>

                {/* Technical Settings Grid */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-subtle)',
                }}>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>Steps</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>{parsedData.steps !== undefined ? parsedData.steps : 'N/A'}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>CFG Scale</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>{parsedData.cfgScale !== undefined ? parsedData.cfgScale : 'N/A'}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>Sampler</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>{parsedData.sampler || 'N/A'}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>Scheduler</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>{parsedData.scheduler || 'N/A'}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>Dimensiones Base</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>{parsedData.width && parsedData.height ? `${parsedData.width}x${parsedData.height}` : 'N/A'}</div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.03)', padding: '6px 10px', borderRadius: 4 }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>Semilla (Seed)</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#10b981' }}>-1 (Siempre Aleatoria)</div>
                  </div>
                </div>

                {/* Hires. fix box if enabled */}
                {parsedData.hiresFix?.enabled && (
                  <div style={{
                    background: 'rgba(139, 92, 246, 0.08)',
                    border: '1px solid rgba(139, 92, 246, 0.3)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 12px',
                  }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#c4b5fd', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>🔍 Hires. fix (Escalado de Alta Resolución Activo)</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontSize: '0.74rem' }}>
                      <div>Upscaler: <b>{parsedData.hiresFix.upscaler}</b></div>
                      <div>Escala: <b>{parsedData.hiresFix.scale}x</b></div>
                      <div>Pasos Hires: <b>{parsedData.hiresFix.steps}</b></div>
                      <div>Denoising: <b>{parsedData.hiresFix.denoisingStrength}</b></div>
                    </div>
                  </div>
                )}

                {/* ADetailer tabs list */}
                {parsedData.adetailerTabs && parsedData.adetailerTabs.length > 0 && (
                  <div style={{
                    background: 'rgba(6, 182, 212, 0.06)',
                    border: '1px solid rgba(6, 182, 212, 0.25)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 12px',
                  }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent-cyan)', marginBottom: 8 }}>
                      🎯 ADetailer Activo ({parsedData.adetailerTabs.length} pestañas / detectores):
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {parsedData.adetailerTabs.map((tab) => (
                        <div
                          key={tab.tabIndex}
                          style={{
                            background: 'rgba(0,0,0,0.3)',
                            padding: '6px 10px',
                            borderRadius: 4,
                            fontSize: '0.74rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: 700, color: '#fff' }}>
                              Pestaña {tab.tabIndex}: <span style={{ color: 'var(--accent-cyan)' }}>{tab.model}</span>
                            </span>
                            <span style={{ color: 'var(--text-dim)', fontSize: '0.7rem' }}>
                              Conf: {tab.confidence} | Denoise: {tab.denoisingStrength}
                            </span>
                          </div>
                          {tab.prompt && (
                            <div style={{ color: '#c4b5fd', fontSize: '0.7rem' }}>
                              <b>Prompt:</b> {tab.prompt}
                            </div>
                          )}
                          {tab.negativePrompt && (
                            <div style={{ color: '#fda4af', fontSize: '0.7rem' }}>
                              <b>Neg:</b> {tab.negativePrompt}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 24px',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
            Los parámetros técnicos y el Negative Prompt se transferirán a Forge SD.
          </span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={onClose} className="btn btn-secondary">
              Cancelar
            </button>
            {parsedData && onApplyConfig && (
              <button onClick={handleApply} className="btn btn-primary">
                <CheckCircle2 size={16} />
                <span>Aplicar Parámetros a Forge SD</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
