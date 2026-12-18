// Encryption of sensitive values (ID numbers, passport numbers, passport photos and documents) with AES-GCM and the
// key in the TRAVEL_DATA_KEY secret (32 random bytes, base64). A sealed value is "v1:" + base64(IV ‖ ciphertext);
// files are sealed in parts the same way. Without the key nothing sensitive is written (vaultReady is false).

export type VaultEnv = { TRAVEL_DATA_KEY?: string };

let cached: { raw: string; key: CryptoKey } | null = null;

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function vaultReady(env: VaultEnv): boolean {
  try {
    return !!env.TRAVEL_DATA_KEY && unb64(env.TRAVEL_DATA_KEY.trim()).length === 32;
  } catch {
    return false;
  }
}

async function keyOf(env: VaultEnv): Promise<CryptoKey> {
  const raw = env.TRAVEL_DATA_KEY?.trim() ?? "";
  if (cached?.raw === raw) return cached.key;
  const bytes = unb64(raw);
  if (bytes.length !== 32) throw new Error("vault_not_configured");
  const key = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  cached = { raw, key };
  return key;
}

export async function sealBytes(env: VaultEnv, data: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(env), data));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return "v1:" + b64(out);
}

export async function openBytes(env: VaultEnv, sealed: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!sealed.startsWith("v1:")) throw new Error("bad_sealed");
  const all = unb64(sealed.slice(3));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await keyOf(env), all.slice(12));
  return new Uint8Array(plain);
}

export async function seal(env: VaultEnv, text: string): Promise<string> {
  return sealBytes(env, new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>);
}

export async function open(env: VaultEnv, sealed: string): Promise<string> {
  return new TextDecoder().decode(await openBytes(env, sealed));
}
