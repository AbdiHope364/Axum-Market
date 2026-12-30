import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import sharp from 'sharp';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_PIXELS = 40_000_000;
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp', 'avif'];

export async function POST(req: Request) {
  try {
    const session = await getSession();

    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return NextResponse.json(
        { error: 'No image file uploaded' },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'Image must be between 1 byte and 10 MB' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    let optimizedBuffer: Buffer;

    try {
      const image = sharp(buffer, {
        limitInputPixels: MAX_PIXELS,
        failOn: 'error',
      });

      const metadata = await image.metadata();

      if (
        !metadata.format ||
        !ALLOWED_FORMATS.includes(metadata.format)
      ) {
        return NextResponse.json(
          { error: 'Only JPEG, PNG, WebP, and AVIF images are allowed' },
          { status: 400 }
        );
      }

      optimizedBuffer = await image
        .rotate()
        .resize(1600, 1600, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({
          quality: 80,
          effort: 4,
        })
        .toBuffer();
    } catch {
      return NextResponse.json(
        { error: 'Invalid or unsupported image file' },
        { status: 400 }
      );
    }

    const uploadDir =
      process.env.UPLOAD_DIR ||
      path.join(process.cwd(), '..', 'web', 'public', 'uploads');

    await mkdir(uploadDir, { recursive: true });

    const uniqueSuffix =
      `${Date.now()}-${Math.round(Math.random() * 1e9)}`;

    const filename = `img_${uniqueSuffix}.webp`;
    const filepath = path.join(uploadDir, filename);

    await writeFile(filepath, optimizedBuffer);

    const imageUrl = `/uploads/${filename}`;

    return NextResponse.json({
      success: true,
      imageUrl,
      format: 'webp',
      size: optimizedBuffer.length,
    });
  } catch (error) {
    console.error('Admin upload error:', error);

    return NextResponse.json(
      { error: 'Failed to upload image' },
      { status: 500 }
    );
  }
}
