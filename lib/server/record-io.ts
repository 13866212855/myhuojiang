import fs from 'node:fs';
import type { NextRequest } from 'next/server';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  getExtension,
  guessMimeType,
  isSafeId,
  recordUploadDir,
} from './records';

export interface ParsedRecordPayload {
  rawRecord: unknown;
  fileBlobs: Map<string, File>;
}

export async function parseRecordPayload(request: NextRequest): Promise<ParsedRecordPayload> {
  const contentType = request.headers.get('content-type') || '';
  const fileBlobs = new Map<string, File>();
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const recordText = form.get('record');
    if (typeof recordText !== 'string') {
      throw new Error('缺少记录数据');
    }
    let rawRecord: unknown;
    try {
      rawRecord = JSON.parse(recordText);
    } catch {
      throw new Error('记录数据格式不正确');
    }
    for (const [key, value] of form.entries()) {
      if (!key.startsWith('file__')) continue;
      if (typeof value === 'string') continue;
      const fileId = key.slice('file__'.length);
      if (!isSafeId(fileId)) continue;
      fileBlobs.set(fileId, value as File);
    }
    return { rawRecord, fileBlobs };
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new Error('请求数据格式不正确');
  }
  const container = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  return { rawRecord: container.record ?? body, fileBlobs };
}

export interface StoredUpload {
  fileId: string;
  storedName: string;
  size: number;
  mimeType: string;
}

export async function saveUploadedFile(params: {
  ownerId: string;
  recordId: string;
  fileId: string;
  blob: File;
  originalName: string;
}): Promise<StoredUpload> {
  const { ownerId, recordId, fileId, blob, originalName } = params;
  if (!isSafeId(fileId)) throw new Error('非法的文件标识');
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('单个文件大小不能超过 20MB');
  }
  const ext = getExtension(originalName) || getExtension(blob.name || '');
  if (!ext) {
    const rawExt = (originalName || blob.name || '').toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || '';
    throw new Error(`不支持的文件类型${rawExt ? `：${rawExt}` : ''}，请上传图片、PDF 或 Office 文档`);
  }
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new Error('不支持的文件类型');
  }
  const dir = recordUploadDir(ownerId, recordId);
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${fileId}${ext}`;
  const buffer = Buffer.from(await blob.arrayBuffer());
  fs.writeFileSync(`${dir}/${storedName}`, buffer);
  return {
    fileId,
    storedName,
    size: buffer.length,
    mimeType: blob.type || guessMimeType(originalName),
  };
}
