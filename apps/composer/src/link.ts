import { parseScene, sceneToJson, type SceneFile } from '@ascii-scene-studio/elements';

const toUrl = (bytes: Uint8Array): string => {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromUrl = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const pipe = async (bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer());

/** Packs a scene into text for the end of an address. */
export async function packScene(scene: SceneFile): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(sceneToJson(scene)));
  return `s=${toUrl(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
}

/** Reads the scene in an address. Null when there is none. Links from earlier versions work too. */
export async function unpackScene(hash: string): Promise<SceneFile | null> {
  const [, kind, code] = /(?:^|[#&])(s|scene)=([^&]+)/.exec(hash) ?? [];
  if (!code) return null;
  const bytes = fromUrl(code);
  const text = new TextDecoder().decode(kind === 's' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes);
  return parseScene(JSON.parse(text));
}
