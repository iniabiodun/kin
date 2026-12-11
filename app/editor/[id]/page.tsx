import { prisma } from '@/lib/db';
import { notFound } from 'next/navigation';
import { EditorView } from '@/components/editor/EditorView';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditorPage({ params }: PageProps) {
  const { id } = await params;

  const article = await prisma.article.findUnique({
    where: { id },
    include: {
      brainstormMessages: {
        orderBy: { createdAt: 'asc' },
      },
      suggestions: {
        where: { status: 'pending' },
        orderBy: { createdAt: 'desc' },
      },
      materials: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!article) {
    notFound();
  }

  return <EditorView article={article} />;
}
