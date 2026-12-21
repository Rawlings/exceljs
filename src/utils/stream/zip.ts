import * as fflate from 'fflate';

export function toU8(data: Uint8Array | ArrayBuffer | Buffer | string): Uint8Array {
  if (typeof data === 'string') {
    return fflate.strToU8(data);
  }
  if (data instanceof Uint8Array) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(0);
}

export function unzip(input: Uint8Array | Buffer | ArrayBuffer): Record<string, Buffer> {
  if (
    !input ||
    (typeof input !== 'string' && !(input instanceof Uint8Array) && !(input instanceof ArrayBuffer))
  ) {
    throw new Error(
      "Can't read the data of 'the loaded zip file'. Is it in a supported JavaScript type (String, Blob, ArrayBuffer, etc) ?",
    );
  }
  const u8 = toU8(input);
  const unzipped = fflate.unzipSync(u8);
  const result: Record<string, Buffer> = {};
  for (const [path, content] of Object.entries(unzipped)) {
    result[path.replace(/^\//, '')] = Buffer.from(content);
  }
  return result;
}

export class ZipBuilder {
  private files: Record<string, Uint8Array> = {};
  private pending: Promise<void>[] = [];

  constructor(
    private options: Record<string, unknown> = {},
    private zipOptions: { createFolders?: boolean } = {},
  ) {}

  append(data: unknown, options: { name?: string; base64?: boolean } | string = {}): void {
    const rawName = typeof options === 'string' ? options : (options.name ?? 'file');
    const name = rawName.replace(/^\//, '');
    const isBase64 = typeof options === 'object' && options?.base64;
    const d = data as Record<string, unknown>;

    if (Buffer.isBuffer(data) || data instanceof Uint8Array || data instanceof ArrayBuffer) {
      this.files[name] = toU8(data);
    } else if (typeof data === 'string') {
      this.files[name] = isBase64 ? toU8(Buffer.from(data, 'base64')) : toU8(data);
    } else if (data && typeof d.xml === 'string') {
      this.files[name] = toU8(d.xml);
    } else if (data && typeof d.toXml === 'function') {
      this.files[name] = toU8((d.toXml as () => string)());
    } else if (data && typeof d.toBuffer === 'function') {
      const buf = (d.toBuffer as () => unknown)();
      this.files[name] = toU8(buf as Uint8Array | string);
    } else if (data && typeof data === 'object' && 'then' in data) {
      this.pending.push(
        (data as Promise<unknown>).then((resolved) => {
          const u8 = toU8(resolved as Uint8Array | string);
          this.files[name] = u8;
        }),
      );
    } else {
      this.files[name] = toU8(String(data ?? ''));
    }
  }

  file(name: string, data: unknown, options: Record<string, unknown> = {}): void {
    this.append(data, { name, ...options });
  }

  /**
   * With `createFolders`, behave like JSZip (used by the original non-streaming writer): add an
   * explicit entry for every parent folder, directly before the first file that lives in it.
   */
  private withFolderEntries(): Record<string, Uint8Array> {
    if (!this.zipOptions.createFolders) return this.files;
    const entries: Record<string, Uint8Array> = {};
    for (const [name, data] of Object.entries(this.files)) {
      const segments = name.split('/').slice(0, -1);
      let folder = '';
      for (const segment of segments) {
        folder += `${segment}/`;
        entries[folder] ??= new Uint8Array(0);
      }
      entries[name] = data;
    }
    return entries;
  }

  generateSync(): Buffer {
    let level: fflate.DeflateOptions['level'] = 6;
    const compressionOptions = this.options.compressionOptions as { level?: number } | undefined;
    // archiver style options used by the streaming WorkbookWriter: `{ store, zlib: { level } }`
    const zlib = this.options.zlib as { level?: number } | undefined;
    if (this.options.compression === 'STORE' || this.options.store === true) {
      level = 0;
    } else if (compressionOptions?.level !== undefined) {
      level = compressionOptions.level as fflate.DeflateOptions['level'];
    } else if (zlib?.level !== undefined) {
      level = zlib.level as fflate.DeflateOptions['level'];
    } else if (this.options.compressionLevel !== undefined) {
      level = this.options.compressionLevel as fflate.DeflateOptions['level'];
    }
    return Buffer.from(fflate.zipSync(this.withFolderEntries(), { level }));
  }

  async generateAsync(): Promise<Buffer> {
    if (this.pending.length > 0) {
      await Promise.all(this.pending);
    }
    return this.generateSync();
  }
}

export { ZipBuilder as ZipWriter };
export default { unzip, ZipBuilder, ZipWriter: ZipBuilder };
