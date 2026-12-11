import { prisma } from '@/lib/db';
import { HomePage } from '@/components/HomePage';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const articles = await prisma.article.findMany({
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      title: true,
      content: true,
      status: true,
      wordCount: true,
      aiSummary: true,
      updatedAt: true,
    },
  });

  return <HomePage articles={articles} />;
}
