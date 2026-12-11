import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; suggestionId: string }> }
) {
  const { suggestionId } = await params;

  try {
    const body = await request.json();
    const { status } = body;

    if (!status || !['pending', 'accepted', 'dismissed'].includes(status)) {
      return NextResponse.json({ error: 'Valid status is required' }, { status: 400 });
    }

    const suggestion = await prisma.suggestion.update({
      where: { id: suggestionId },
      data: { status },
    });

    return NextResponse.json(suggestion);
  } catch {
    return NextResponse.json({ error: 'Suggestion not found' }, { status: 404 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; suggestionId: string }> }
) {
  const { suggestionId } = await params;

  try {
    await prisma.suggestion.delete({
      where: { id: suggestionId },
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Suggestion not found' }, { status: 404 });
  }
}
