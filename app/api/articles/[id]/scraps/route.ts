import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const scraps = await prisma.scrap.findMany({
    where: { articleId: id },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(scraps);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const body = await request.json();
    const { content } = body;

    if (!content) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const article = await prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      return NextResponse.json({ error: 'Article not found' }, { status: 404 });
    }

    const scrap = await prisma.scrap.create({
      data: {
        articleId: id,
        content,
      },
    });

    return NextResponse.json(scrap, { status: 201 });
  } catch (error) {
    console.error('Error creating scrap:', error);
    return NextResponse.json({ error: 'Failed to create scrap' }, { status: 500 });
  }
}
