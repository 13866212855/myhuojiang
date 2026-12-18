import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { DEFAULT_CATEGORIES, type RecognizeResult } from '@/lib/types';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
]);

function normalizeDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/(\d{4})\s*[-年./]\s*(\d{1,2})\s*[-月./]\s*(\d{1,2})/);
  if (match) {
    const y = match[1];
    const m = match[2].padStart(2, '0');
    const d = match[3].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }
  const ym = trimmed.match(/(\d{4})\s*[-年./]\s*(\d{1,2})/);
  if (ym) {
    const y = ym[1];
    const m = ym[2].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12) {
      return `${y}-${m}-01`;
    }
  }
  return '';
}

function parseModelJson(content: string): Record<string, unknown> | null {
  if (!content) return null;
  let text = content.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) text = fenceMatch[1].trim();
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 继续尝试截取第一个 JSON 对象
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // 忽略
    }
  }
  return null;
}

function pickString(value: unknown, maxLength: number): string {
  if (typeof value === 'number') value = String(value);
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["'“”]+|["'“”]+$/g, '').slice(0, maxLength);
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;

  const apiKey = process.env.LLM_API_KEY || process.env.AGNES_API_KEY || '';
  if (!apiKey) {
    return jsonError(
      '图片识别服务尚未配置，请联系管理员在服务器环境变量中设置 LLM_API_KEY 后重试。',
      503
    );
  }
  const baseUrl = (process.env.LLM_API_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/+$/, '');
  const model = process.env.LLM_VISION_MODEL || 'agnes-2.5-flash';

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError('请求格式不正确，请上传图片文件', 400);
  }
  const rawFile = form.get('image') || form.get('file');
  if (!(rawFile instanceof File)) {
    return jsonError('请选择需要识别的获奖证书图片', 400);
  }
  if (rawFile.size <= 0) return jsonError('图片文件为空', 400);
  if (rawFile.size > MAX_IMAGE_BYTES) return jsonError('图片大小不能超过 10MB', 400);

  let mime = (rawFile.type || '').toLowerCase();
  const lowerName = (rawFile.name || '').toLowerCase();
  if (!mime || mime === 'application/octet-stream') {
    if (/\.(jpg|jpeg)$/.test(lowerName)) mime = 'image/jpeg';
    else if (lowerName.endsWith('.png')) mime = 'image/png';
    else if (lowerName.endsWith('.webp')) mime = 'image/webp';
    else if (lowerName.endsWith('.gif')) mime = 'image/gif';
    else if (lowerName.endsWith('.bmp')) mime = 'image/bmp';
  }
  const isImage =
    ALLOWED_IMAGE_MIME.has(mime) || /\.(jpg|jpeg|png|webp|gif|bmp)$/.test(lowerName);
  if (!isImage) {
    return jsonError('仅支持识别图片格式的获奖证书（JPG / PNG / WebP 等）', 400);
  }

  const buffer = Buffer.from(await rawFile.arrayBuffer());
  const dataUrl = `data:${mime.startsWith('image/') ? mime : 'image/jpeg'};base64,${buffer.toString('base64')}`;

  const systemPrompt = [
    '你是一个帮助教师整理获奖证书/荣誉材料的智能识别助手。',
    '请仔细阅读用户上传的证书图片，提取其中的关键信息，并只输出一个 JSON 对象，不要输出任何解释、Markdown 或多余文字。',
    'JSON 字段要求：',
    '- title：材料名称，优先使用证书上的奖项全称（例如“2025年全国青少年科技创新大赛优秀指导教师”或“XX市优秀教研论文评选一等奖”），如果图片中同时有活动名称和获奖等次，title 应包含活动名称与获奖等次但不要包含获奖人姓名。',
    '- category：材料类型，只能从以下选项中选择最匹配的一项："证书"、"论文"、"教学案例"、"课题研究"、"公开课/录像"、"其他"。荣誉证书、获奖证书、指导教师证书选 "证书"；论文获奖选 "论文"；案例评选选 "教学案例"；课题立项/结题选 "课题研究"；公开课、优质课、录像课选 "公开课/录像"。',
    '- awardLevel：获奖名称或等级，例如 "一等奖"、"二等奖"、"优秀指导教师"、"特等奖"；若证书只写荣誉称号可填该称号。',
    '- awardDate：证书落款日期或获奖日期，格式必须为 YYYY-MM-DD；若只有年月则补为当月 01 日；无法识别则填空字符串。',
    '- issuer：颁发单位/发证机关全称（例如“中国科协青少年科技中心”、“XX市教育局”）；证书上有多个落款单位时用顿号连接。',
    '- tags：字符串数组，2-4 个检索标签，例如 ["科技辅导员","青少年科技创新","省级"]。',
    '- notes：一句话中文备注，说明证书上的关键信息（如获奖人姓名、项目名称、证书编号等），没有则填空字符串。',
    '如果图片不是证书而只是活动照片、文件或其他内容，请根据图片内容尽量填写 title 与 category，其余字段留空字符串或空数组。',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 800,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: '请识别这张获奖证书图片，并按要求的 JSON 格式返回字段。',
              },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const aborted = err instanceof Error && err.name === 'AbortError';
    return jsonError(
      aborted ? '图片识别超时，请稍后重试或手动填写。' : '无法连接图片识别服务，请稍后重试或手动填写。',
      aborted ? 504 : 502
    );
  }
  clearTimeout(timer);

  if (!upstream.ok) {
    return jsonError(`图片识别服务暂时不可用（状态码 ${upstream.status}），请稍后重试或手动填写。`, 502);
  }

  let payload: unknown;
  try {
    payload = await upstream.json();
  } catch {
    return jsonError('图片识别服务返回了无法解析的数据。', 502);
  }
  const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })
    ?.choices?.[0]?.message?.content;
  const contentText = typeof content === 'string' ? content : '';
  const parsed = parseModelJson(contentText);
  if (!parsed) {
    return jsonError('图片识别结果解析失败，请重试或手动填写。', 502);
  }

  const rawCategory = pickString(parsed.category, 60);
  const category = (DEFAULT_CATEGORIES as readonly string[]).includes(rawCategory)
    ? rawCategory
    : rawCategory
    ? '其他'
    : '';
  const rawTags = Array.isArray(parsed.tags)
    ? parsed.tags
    : typeof parsed.tags === 'string'
    ? parsed.tags.split(/[、,，\s]+/)
    : [];
  const tags = Array.from(
    new Set(
      rawTags
        .map((t) => pickString(t, 20))
        .filter(Boolean)
        .slice(0, 6)
    )
  );

  const data: RecognizeResult = {
    title: pickString(parsed.title, 200),
    category,
    awardLevel: pickString(parsed.awardLevel, 80),
    awardDate: normalizeDate(parsed.awardDate),
    issuer: pickString(parsed.issuer, 160),
    tags,
    notes: pickString(parsed.notes, 400),
  };

  if (!data.title && !data.issuer && !data.awardLevel) {
    return jsonError('未能从图片中识别出有效的证书信息，请尝试更换更清晰的图片或手动填写。', 422);
  }

  return NextResponse.json({ data });
}
