import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const materials = await prisma.material.findMany({
    where: { articleId: id },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(materials);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json();

  const material = await prisma.material.create({
    data: {
      articleId: id,
      type: body.type || 'note',
      title: body.title,
      content: body.content,
      url: body.url || null,
    },
  });

  return NextResponse.json(material);
}
