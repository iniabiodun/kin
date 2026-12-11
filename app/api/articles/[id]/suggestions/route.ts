import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') as 'pending' | 'accepted' | 'dismissed' | null;

  const suggestions = await prisma.suggestion.findMany({
    where: {
      articleId: id,
      ...(status && { status }),
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(suggestions);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const body = await request.json();
    const { content, selectedText, selectionStart, selectionEnd, type, source } = body;

    if (!content) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const article = await prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      return NextResponse.json({ error: 'Article not found' }, { status: 404 });
    }

    const suggestion = await prisma.suggestion.create({
      data: {
        articleId: id,
        content,
        selectedText: selectedText || null,
        selectionStart: selectionStart ?? null,
        selectionEnd: selectionEnd ?? null,
        type: type || 'comment',
        source: source || 'ellis-bot',
      },
    });

    return NextResponse.json(suggestion, { status: 201 });
  } catch (error) {
    console.error('Error creating suggestion:', error);
    return NextResponse.json({ error: 'Failed to create suggestion' }, { status: 500 });
  }
}
