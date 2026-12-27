import { getFreshImageUrl } from '@/lib/notion';

// 노션 응답이 캐시되면 만료된 URL을 받을 수 있으므로 항상 새로 조회
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}$/i;

function errorResponse(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!UUID_PATTERN.test(id)) {
    return errorResponse('Not found', 404);
  }

  try {
    const imageUrl = await getFreshImageUrl(id);
    if (!imageUrl) {
      return errorResponse('Not found', 404);
    }

    const image = await fetch(imageUrl, { cache: 'no-store' });
    const contentType = image.headers.get('content-type') ?? '';
    if (!image.ok || !contentType.startsWith('image/')) {
      throw new Error(`Unexpected image response: ${image.status} ${contentType}`);
    }

    return new Response(image.body, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Error fetching project image:', error);
    return errorResponse('Failed to load image', 502);
  }
}
