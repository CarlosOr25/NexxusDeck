/**
 * PNG Metadata Reader & SD/Forge Parameter Parser
 * Pure TypeScript / JavaScript - runs in browser and node.
 */

export interface ADetailerTabParsed {
  tabIndex: number;
  model: string;
  prompt?: string;
  negativePrompt?: string;
  confidence?: number;
  denoisingStrength?: number;
}

export interface HiresFixParsed {
  enabled: boolean;
  upscaler: string;
  scale: number;
  steps: number;
  denoisingStrength: number;
}

export interface ParsedSDMetadata {
  raw: string;
  prompt: string;
  negativePrompt: string;
  steps?: number;
  sampler?: string;
  scheduler?: string;
  cfgScale?: number;
  seed?: number;
  width?: number;
  height?: number;
  model?: string;
  modelHash?: string;
  clipSkip?: number;
  hiresFix?: HiresFixParsed;
  adetailerTabs: ADetailerTabParsed[];
  adetailerFace?: boolean;
  adetailerHand?: boolean;
}

/**
 * Lee chunks 'tEXt' o 'iTXt' de un ArrayBuffer PNG y extrae el texto del chunk 'parameters'
 */
export function extractPngMetadata(arrayBuffer: ArrayBuffer): string | null {
  const dataView = new DataView(arrayBuffer);
  const uint8 = new Uint8Array(arrayBuffer);

  // Validar firma PNG (\x89PNG\r\n\x1a\n)
  if (
    uint8[0] !== 0x89 ||
    uint8[1] !== 0x50 ||
    uint8[2] !== 0x4e ||
    uint8[3] !== 0x47
  ) {
    return null;
  }

  let offset = 8;
  const decoder = new TextDecoder('utf-8');

  while (offset < uint8.length - 8) {
    const length = dataView.getUint32(offset);
    const chunkType = String.fromCharCode(
      uint8[offset + 4],
      uint8[offset + 5],
      uint8[offset + 6],
      uint8[offset + 7],
    );

    const chunkDataOffset = offset + 8;

    if (chunkType === 'tEXt') {
      const chunkBytes = uint8.subarray(chunkDataOffset, chunkDataOffset + length);
      const nullIndex = chunkBytes.indexOf(0);
      if (nullIndex !== -1) {
        const keyword = decoder.decode(chunkBytes.subarray(0, nullIndex));
        const text = decoder.decode(chunkBytes.subarray(nullIndex + 1));
        if (keyword.toLowerCase() === 'parameters' || keyword.toLowerCase() === 'comment') {
          return text;
        }
      }
    } else if (chunkType === 'iTXt') {
      const chunkBytes = uint8.subarray(chunkDataOffset, chunkDataOffset + length);
      const nullIndex = chunkBytes.indexOf(0);
      if (nullIndex !== -1) {
        const keyword = decoder.decode(chunkBytes.subarray(0, nullIndex));
        const text = decoder.decode(chunkBytes.subarray(nullIndex + 5));
        if (keyword.toLowerCase() === 'parameters' || keyword.toLowerCase() === 'comment') {
          return text;
        }
      }
    } else if (chunkType === 'IEND') {
      break;
    }

    offset += 12 + length;
  }

  return null;
}

/**
 * Parsea el texto del bloque de parámetros oficial de Stable Diffusion / Forge / WebUI
 */
export function parseSDParameters(rawText: string): ParsedSDMetadata {
  const result: ParsedSDMetadata = {
    raw: rawText,
    prompt: '',
    negativePrompt: '',
    adetailerTabs: [],
  };

  const lines = rawText.split('\n');
  let negPromptIndex = -1;
  let paramsLineIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('Negative prompt:')) {
      negPromptIndex = i;
    } else if (line.includes('Steps:') && (line.includes('Sampler:') || line.includes('CFG scale:'))) {
      paramsLineIndex = i;
    }
  }

  // 1. Extraer Prompt Positivo
  if (negPromptIndex !== -1) {
    result.prompt = lines.slice(0, negPromptIndex).join('\n').trim();
  } else if (paramsLineIndex !== -1) {
    result.prompt = lines.slice(0, paramsLineIndex).join('\n').trim();
  } else {
    result.prompt = rawText.trim();
  }

  // 2. Extraer Negative Prompt
  if (negPromptIndex !== -1) {
    const endIdx = paramsLineIndex !== -1 ? paramsLineIndex : lines.length;
    const negLines = lines.slice(negPromptIndex, endIdx);
    result.negativePrompt = negLines
      .join('\n')
      .replace(/^Negative prompt:\s*/i, '')
      .trim();
  }

  // 3. Extraer Parámetros Técnicos
  if (paramsLineIndex !== -1) {
    const p = lines.slice(paramsLineIndex).join(' ');

    const stepsMatch = p.match(/Steps:\s*(\d+)/i);
    if (stepsMatch) result.steps = parseInt(stepsMatch[1], 10);

    const samplerMatch = p.match(/Sampler:\s*([^,]+)/i);
    if (samplerMatch) result.sampler = samplerMatch[1].trim();

    const schedMatch = p.match(/Schedule type:\s*([^,]+)/i);
    if (schedMatch) result.scheduler = schedMatch[1].trim();

    const cfgMatch = p.match(/CFG scale:\s*([\d.]+)/i);
    if (cfgMatch) result.cfgScale = parseFloat(cfgMatch[1]);

    const seedMatch = p.match(/Seed:\s*(\d+)/i);
    if (seedMatch) result.seed = parseInt(seedMatch[1], 10);

    const sizeMatch = p.match(/Size:\s*(\d+)x(\d+)/i);
    if (sizeMatch) {
      result.width = parseInt(sizeMatch[1], 10);
      result.height = parseInt(sizeMatch[2], 10);
    }

    const modelMatch = p.match(/Model:\s*([^,]+)/i);
    if (modelMatch) result.model = modelMatch[1].trim();

    const hashMatch = p.match(/Model hash:\s*([^,]+)/i);
    if (hashMatch) result.modelHash = hashMatch[1].trim();

    const clipMatch = p.match(/Clip skip:\s*(\d+)/i);
    if (clipMatch) result.clipSkip = parseInt(clipMatch[1], 10);

    // Hires Fix
    if (p.includes('Hires upscaler:') || p.includes('Hires upscale:')) {
      const upscalerMatch = p.match(/Hires upscaler:\s*([^,]+)/i);
      const scaleMatch = p.match(/Hires upscale:\s*([\d.]+)/i);
      const hrStepsMatch = p.match(/Hires steps:\s*(\d+)/i);
      const denoiseMatch = p.match(/Denoising strength:\s*([\d.]+)/i);
      result.hiresFix = {
        enabled: true,
        upscaler: upscalerMatch ? upscalerMatch[1].trim() : 'R-ESRGAN 4x+ Anime6B',
        scale: scaleMatch ? parseFloat(scaleMatch[1]) : 1.5,
        steps: hrStepsMatch ? parseInt(hrStepsMatch[1], 10) : 15,
        denoisingStrength: denoiseMatch ? parseFloat(denoiseMatch[1]) : 0.35,
      };
    }

    // ADetailer tabs (1st, 2nd, 3rd, 4th)
    const prefixes = ['', ' 2nd', ' 3rd', ' 4th'];
    for (let t = 0; t < prefixes.length; t++) {
      const pfx = prefixes[t];
      const modelRegex = new RegExp(`ADetailer model${pfx}:\\s*([^,]+)`, 'i');
      const mMatch = p.match(modelRegex);
      if (mMatch && mMatch[1].trim() !== 'None') {
        const confRegex = new RegExp(`ADetailer confidence${pfx}:\\s*([\\d.]+)`, 'i');
        const denRegex = new RegExp(`ADetailer denoising strength${pfx}:\\s*([\\d.]+)`, 'i');
        const promptRegex = new RegExp(`ADetailer prompt${pfx}:\\s*(?:"([^"]+)"|([^,]+))`, 'i');
        const negRegex = new RegExp(`ADetailer negative prompt${pfx}:\\s*(?:"([^"]+)"|([^,]+))`, 'i');

        const confMatch = p.match(confRegex);
        const denMatch = p.match(denRegex);
        const prMatch = p.match(promptRegex);
        const ngMatch = p.match(negRegex);

        const extractedPrompt = prMatch ? (prMatch[1] || prMatch[2] || '').trim() : '';
        const extractedNeg = ngMatch ? (ngMatch[1] || ngMatch[2] || '').trim() : '';

        const modelName = mMatch[1].trim();
        result.adetailerTabs.push({
          tabIndex: t + 1,
          model: modelName,
          confidence: confMatch ? parseFloat(confMatch[1]) : 0.3,
          denoisingStrength: denMatch ? parseFloat(denMatch[1]) : 0.4,
          prompt: extractedPrompt,
          negativePrompt: extractedNeg,
        });

        if (modelName.toLowerCase().includes('face')) result.adetailerFace = true;
        if (modelName.toLowerCase().includes('hand')) result.adetailerHand = true;
      }
    }
  }

  return result;
}
