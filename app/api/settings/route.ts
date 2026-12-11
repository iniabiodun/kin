import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET() {
  let settings = await prisma.settings.findUnique({
    where: { id: 'singleton' },
  });

  if (!settings) {
    settings = await prisma.settings.create({
      data: { id: 'singleton' },
    });
  }

  return NextResponse.json(settings);
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { ellisVoiceGuide } = body;

    const settings = await prisma.settings.upsert({
      where: { id: 'singleton' },
      update: { ellisVoiceGuide },
      create: { id: 'singleton', ellisVoiceGuide },
    });

    return NextResponse.json(settings);
  } catch (error) {
    console.error('Error updating settings:', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
