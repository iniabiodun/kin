import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { countWords } from '@/lib/llm';

type ArticleStatus = 'idea' | 'drafting' | 'ready' | 'published';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') as ArticleStatus | null;

  const articles = await prisma.article.findMany({
    where: status ? { status } : undefined,
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      title: true,
      status: true,
      wordCount: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json(articles);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { title, content, status } = body;

    const wordCount = content ? countWords(content) : 0;

    const article = await prisma.article.create({
      data: {
        title: title || 'Untitled',
        content: content || '',
        status: status || 'idea',
        wordCount,
      },
    });

    return NextResponse.json(article, { status: 201 });
  } catch (error) {
    console.error('Error creating article:', error);
    return NextResponse.json({ error: 'Failed to create article' }, { status: 500 });
  }
}
