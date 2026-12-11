import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { countWords } from '@/lib/llm';
import { formatMarkdownForExport } from '@/lib/markdown';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const format = searchParams.get('format');

  const article = await prisma.article.findUnique({
    where: { id },
    include: {
      brainstormMessages: {
        orderBy: { createdAt: 'asc' },
      },
      suggestions: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!article) {
    return NextResponse.json({ error: 'Article not found' }, { status: 404 });
  }

  if (format === 'markdown') {
    const markdown = formatMarkdownForExport(
      article.title,
      article.content,
      article.createdAt
    );
    return new NextResponse(markdown, {
      headers: {
        'Content-Type': 'text/markdown',
        'Content-Disposition': `attachment; filename="${article.title || 'article'}.md"`,
      },
    });
  }

  return NextResponse.json(article);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const body = await request.json();
    const { title, content, status } = body;

    const updateData: Record<string, unknown> = {};
    
    if (title !== undefined) updateData.title = title;
    if (content !== undefined) {
      updateData.content = content;
      updateData.wordCount = countWords(content);
    }
    if (status !== undefined) updateData.status = status;

    const article = await prisma.article.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(article);
  } catch (error) {
    console.error('Error updating article:', error);
    return NextResponse.json({ error: 'Failed to update article' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    await prisma.article.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Article not found' }, { status: 404 });
  }
}

// The editor autosaves with PATCH; PUT stays for any older caller
export const PATCH = PUT;
