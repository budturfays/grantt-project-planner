import { BlobNotFoundError, BlobPreconditionFailedError, get, put } from '@vercel/blob';

const options = { access: 'private' };

async function load(path) {
  try {
    const result = await get(path, { ...options, useCache: false });
    if (!result?.stream) return null;
    return { body: result.stream, etag: result.blob.etag, json: () => new Response(result.stream).json() };
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export const blobStore = {
  get: load,
  async head(path) {
    const value = await load(path);
    if (!value) return null;
    const { version } = await value.json();
    return { etag: value.etag, customMetadata: { version: String(version) } };
  },
  async put(path, body, config = {}) {
    const match = config.onlyIf?.etagMatches;
    try {
      return await put(path, body, {
        ...options,
        contentType: 'application/json; charset=utf-8',
        addRandomSuffix: false,
        allowOverwrite: Boolean(match),
        ...(match ? { ifMatch: match } : {}),
      });
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) return null;
      throw error;
    }
  },
};
