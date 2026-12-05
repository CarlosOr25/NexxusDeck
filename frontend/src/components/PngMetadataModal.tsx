import React, { useState, useRef } from 'react';
import { X, Upload, Check, Copy, AlertCircle, FileImage } from 'lucide-react';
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
      setErrorMsg('Selecciona una imagen en formato PNG generada por Stable Diffusion o Forge.');
      return;
    }

    setErrorMsg(null);
    setImagePreview(URL.createObjectURL(file));

    try {
      const buffer = await file.arrayBuffer();
      const rawText = extractPngMetadata(buffer);
      let parsed: ParsedSDMetadata | null = null;
      if (rawText) {
        parsed = parseSDParameters(rawText);
        setSourceEngine('Parser Local PNG');
      }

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
          parsed = { ...parsed, ...forgeParsed, raw: forgeRes.info };
          setSourceEngine('Motor Nativo Forge SD');
        }
      } catch {
        // Fallback to local parser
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
    if (e.dataTransfer.files?.[0]) processFile(e.dataTransfer.files[0]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) processFile(e.target.files[0]);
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
        className="ivory-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 780,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 28px 64px rgba(0, 0, 0, 0.8)',
        }}
      >
        <div
          style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid rgba(20, 19, 17, 0.14)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileImage size={20} color="var(--accent)" />
            <div>
              <h3
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 26,
                  fontWeight: 700,
                  lineHeight: 1.08,
                }}
              >
                Extractor de Metadatos PNG
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--ink-on-ivory-muted)', marginTop: 2 }}>
                Importa parámetros exactos desde una imagen generada en Forge SD
              </p>
            </div>
          </div>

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

        <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '1.5px dashed rgba(20, 19, 17, 0.34)',
              borderRadius: 6,
              padding: '22px 18px',
              textAlign: 'center',
              cursor: 'pointer',
              background: 'rgba(20, 19, 17, 0.04)',
            }}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/png"
              style={{ display: 'none' }}
            />
            <Upload size={24} color="var(--accent)" style={{ margin: '0 auto 6px' }} />
            <strong style={{ display: 'block', fontSize: 13.5 }}>
              Arrastra un archivo PNG aquí o haz clic para seleccionar
            </strong>
            <span style={{ fontSize: 12, color: 'var(--ink-on-ivory-muted)' }}>
              Lee Steps, CFG Scale, Sampler, Scheduler, Hires. Fix y ADetailer
            </span>
          </div>

          {errorMsg && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 6,
                background: 'rgba(184, 56, 71, 0.12)',
                border: '1px solid rgba(184, 56, 71, 0.35)',
                color: 'var(--danger)',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {parsedData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Parámetros detectados</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    padding: '3px 8px',
                    borderRadius: 4,
                    background: 'var(--ink-on-ivory)',
                    color: 'var(--ivory-sheet)',
                  }}
                >
                  {sourceEngine}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                {[
                  { label: 'Sampler', value: parsedData.sampler || '—' },
                  { label: 'Steps / CFG', value: `${parsedData.steps ?? '—'} · ${parsedData.cfgScale ?? '—'}` },
                  { label: 'Resolución', value: parsedData.width && parsedData.height ? `${parsedData.width} × ${parsedData.height}` : '—' },
                  { label: 'Modelo', value: parsedData.model || '—' },
                ].map((kv) => (
                  <div
                    key={kv.label}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 5,
                      background: 'rgba(20, 19, 17, 0.06)',
                    }}
                  >
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)' }}>
                      {kv.label}
                    </small>
                    <strong
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12,
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {kv.value}
                    </strong>
                  </div>
                ))}
              </div>

              {parsedData.negativePrompt && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <small style={{ fontWeight: 600, color: 'var(--ink-on-ivory-muted)' }}>Negative Prompt</small>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(parsedData.negativePrompt!, 'neg')}
                      className="btn btn-ivory-outline btn-sm"
                    >
                      {copiedField === 'neg' ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedField === 'neg' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 5,
                      background: 'rgba(255, 255, 255, 0.5)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11.5,
                      maxHeight: 80,
                      overflowY: 'auto',
                    }}
                  >
                    {parsedData.negativePrompt}
                  </div>
                </div>
              )}

              {imagePreview && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img
                    src={imagePreview}
                    alt="PNG Preview"
                    style={{ width: 52, height: 72, objectFit: 'cover', borderRadius: 4 }}
                  />
                  <span style={{ fontSize: 12, color: 'var(--ink-on-ivory-muted)' }}>
                    Haz clic en «Aplicar al Mazo» para guardar estos parámetros en Forge SD.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            padding: '14px 24px 20px',
            borderTop: '1px solid rgba(20, 19, 17, 0.14)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          <button type="button" onClick={onClose} className="btn btn-ivory-outline">
            Cancelar
          </button>
          {onApplyConfig && (
            <button
              type="button"
              onClick={handleApply}
              disabled={!parsedData}
              className="btn btn-accent"
            >
              Aplicar al Mazo
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
