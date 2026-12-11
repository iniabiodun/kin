import { prisma } from '@/lib/db';
import { SettingsView } from '@/components/SettingsView';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  let settings = await prisma.settings.findUnique({
    where: { id: 'singleton' },
  });

  if (!settings) {
    settings = await prisma.settings.create({
      data: { id: 'singleton' },
    });
  }

  return <SettingsView initialVoiceGuide={settings.ellisVoiceGuide} />;
}
