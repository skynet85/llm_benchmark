import type { RigInfo } from '../types';

/**
 * Where the hardware description comes from, in order of trustworthiness.
 *
 * 1. `rig.json` — written by rig-info.bat from the real system, mounted into
 *    the container. Exact: CPU model, RAM, every GPU with its VRAM.
 * 2. The browser — always available, but limited and partly approximate. See
 *    the caveats below; they are real and worth stating on the page.
 *
 * LM Studio has no hardware endpoint (`lms runtime survey` is CLI-only), so
 * there is no third option. What the API *does* tell us is which engine ran the
 * model, which is captured separately from the response `runtime` block.
 */

/* --------------------------------------------------------------- rig.json - */

export async function fetchRigFile(signal?: AbortSignal): Promise<RigInfo | null> {
  try {
    const res = await fetch('rig.json', { cache: 'no-store', signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RigInfo> & { placeholder?: boolean };
    // start.bat creates an empty placeholder so the bind mount always resolves.
    if (data.placeholder || (!data.cpu && !data.gpus?.length)) return null;
    return { ...data, source: 'file' } as RigInfo;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- browser - */

interface GpuAdapterInfo {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

/** WebGPU exposes a cleaner adapter description than WebGL, when available. */
async function gpuFromWebGpu(): Promise<string | undefined> {
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<{ info?: GpuAdapterInfo } | null> };
  };
  if (!nav.gpu) return undefined;
  try {
    const adapter = await nav.gpu.requestAdapter();
    const info = adapter?.info;
    if (!info) return undefined;
    const parts = [info.vendor, info.architecture, info.device, info.description].filter(Boolean);
    return parts.length ? parts.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

/** Classic fallback: the unmasked WebGL renderer string. */
function gpuFromWebGl(): string | undefined {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return undefined;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string)
      : (gl.getParameter(gl.RENDERER) as string);
    // Chrome wraps it: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 …)"
    const angle = raw?.match(/^ANGLE \((.+)\)$/);
    return (angle ? angle[1] : raw)?.trim() || undefined;
  } catch {
    return undefined;
  }
}

async function detectOs(): Promise<string | undefined> {
  const nav = navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      getHighEntropyValues(hints: string[]): Promise<Record<string, string>>;
    };
  };
  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const data = await nav.userAgentData.getHighEntropyValues(['platformVersion', 'architecture']);
      const bits = [nav.userAgentData.platform, data.platformVersion, data.architecture].filter(
        Boolean,
      );
      if (bits.length) return bits.join(' ');
    } catch {
      /* fall through to the user agent string */
    }
  }
  const ua = navigator.userAgent;
  const match = ua.match(/\(([^)]+)\)/);
  return match ? match[1] : ua;
}

export async function detectBrowserRig(): Promise<RigInfo> {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const gpu = (await gpuFromWebGpu()) ?? gpuFromWebGl();

  return {
    source: 'browser',
    approximate: true,
    cpuThreads: navigator.hardwareConcurrency || undefined,
    // Chrome reports this in coarse buckets and caps it at 8 for privacy, so a
    // 64 GB machine also reports 8. Presented as "at least".
    ramGb: nav.deviceMemory,
    gpus: gpu ? [{ name: gpu }] : undefined,
    os: await detectOs(),
    note:
      'A böngészőből olvasva. A látott GPU az, amelyik ezt a lapot rendereli — több GPU esetén ' +
      'az LM Studio másikat is használhat. A memória durva böngésző-becslés. A valódi ' +
      'specifikációhoz futtasd a rig-info.bat-ot.',
  };
}

/** File first, browser as the fallback. */
export async function detectRig(signal?: AbortSignal): Promise<RigInfo> {
  return (await fetchRigFile(signal)) ?? (await detectBrowserRig());
}
