import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Clear existing data
  await prisma.material.deleteMany();
  await prisma.suggestion.deleteMany();
  await prisma.brainstormMessage.deleteMany();
  await prisma.scrap.deleteMany();
  await prisma.article.deleteMany();
  await prisma.settings.deleteMany();

  // Create settings
  await prisma.settings.create({
    data: {
      id: 'singleton',
      ellisVoiceGuide: `You are Ellis, a thoughtful writing partner. Your role is to help Ini discover and develop her ideas through conversation. Ask questions that illuminate, offer perspectives that expand, and suggest angles she might not have considered. You are curious, supportive, and genuinely interested in helping her find what she thinks. Keep responses conversational and focused. When she's stuck, ask questions rather than providing answers. When she has a direction, help her explore it more deeply.`,
    },
  });

  // Create articles with realistic content
  const article1 = await prisma.article.create({
    data: {
      title: 'The quiet luxury of doing nothing',
      content: `<p>There's a particular kind of luxury that doesn't cost anything. It lives in the pause between tasks, in the moment you decide not to fill the silence with something productive.</p>
<p>I've been thinking about rest lately—not the kind you schedule or the kind that comes wrapped in a spa day, but the small, unstructured rest that happens when you simply stop.</p>
<h2>The case for empty hours</h2>
<p>We've built entire industries around optimising our downtime. Rest has become another thing to get right, another opportunity for self-improvement. But what if the point of rest is precisely that it has no point?</p>
<p>Last Sunday I spent two hours watching rain hit the window. I didn't take a photo. I didn't write about it until now. I just watched.</p>
<p>It felt radical.</p>
<h2>What we lose when we fill every gap</h2>
<p>The in-between moments used to be ours. Waiting for a bus, standing in a queue, the minutes before a meeting starts. Now we reach for our phones, filling each gap with scrolling, checking, consuming.</p>
<p>I wonder what thoughts we're crowding out. What half-formed ideas never get the space to become whole.</p>`,
      status: 'drafting',
      wordCount: 213,
    },
  });

  // Add brainstorm messages to article 1
  await prisma.brainstormMessage.createMany({
    data: [
      {
        articleId: article1.id,
        role: 'user',
        content: 'I want to write about rest but I don\'t want it to be another productivity piece',
      },
      {
        articleId: article1.id,
        role: 'assistant',
        content: 'What if you explored rest as something that resists being useful? The interesting tension might be between how we\'ve commodified even our downtime versus the kind of rest that refuses to have a purpose.',
      },
      {
        articleId: article1.id,
        role: 'user',
        content: 'Yes! Like how doing nothing has become almost transgressive',
      },
      {
        articleId: article1.id,
        role: 'assistant',
        content: 'That\'s a compelling angle. The guilt we feel when we\'re not being productive, even during our supposed rest time. You could explore specific moments where you\'ve experienced this—the discomfort of an empty afternoon, the urge to fill silence with podcasts. What does it feel like to resist that urge?',
      },
    ],
  });

  const article2 = await prisma.article.create({
    data: {
      title: 'Letters I never sent',
      content: `<p>I keep a folder on my desktop called "unsent." It's where the honest versions go—the ones written in the heat of the moment, before diplomacy took over.</p>
<h2>The first draft self</h2>
<p>There's something clarifying about writing a letter you never intend to send. You say the thing. The whole thing. Without softening the edges or performing restraint.</p>
<p>Most of these letters are to people who will never read them. Some are to past versions of myself. One is to a city I used to live in.</p>
<p>The act of writing them is enough. The catharsis comes from articulation, not delivery.</p>`,
      status: 'idea',
      wordCount: 110,
    },
  });

  const article3 = await prisma.article.create({
    data: {
      title: 'On leaving things unfinished',
      content: `<p>Not every book deserves to be finished. Not every project needs completion. There's wisdom in knowing when to walk away from something that's taught you what it had to teach.</p>
<h2>The sunk cost of finishing</h2>
<p>We're told that quitting is failure. But sometimes the most courageous thing is to stop—to acknowledge that your time and energy belong elsewhere now.</p>
<p>I have three half-written novels in a drawer. Each one got me closer to understanding what I actually wanted to say. None of them needed to be whole to do that work.</p>
<h2>Permission to abandon</h2>
<p>What if we gave ourselves permission to start things just to see where they lead? To begin without the obligation to finish?</p>`,
      status: 'ready',
      wordCount: 130,
    },
  });

  // Add brainstorm messages to article 3
  await prisma.brainstormMessage.createMany({
    data: [
      {
        articleId: article3.id,
        role: 'user',
        content: 'I\'m worried this comes across as making excuses for not finishing things',
      },
      {
        articleId: article3.id,
        role: 'assistant',
        content: 'That\'s a fair concern. What if you framed it more as wisdom about where to invest energy rather than permission to give up? The distinction might be between abandoning out of avoidance versus choosing to redirect because something has served its purpose.',
      },
    ],
  });

  // Add a suggestion to article 3
  await prisma.suggestion.create({
    data: {
      articleId: article3.id,
      type: 'edit',
      selectedText: 'Not every book deserves to be finished.',
      suggestedText: 'Not every book needs to be finished.',
      content: 'Consider softening "deserves" to "needs"—it maintains your point while feeling less judgmental toward the books themselves.',
      status: 'pending',
    },
  });

  const article4 = await prisma.article.create({
    data: {
      title: 'The art of being interruptible',
      content: `<p>Deep work is overrated. Or at least, the cult of deep work is. We've turned uninterruptibility into a virtue, as if the most valuable thing we can do is become unreachable.</p>
<p>But some of my best ideas have come from interruptions. A conversation that derailed my morning. A child's question that broke my concentration.</p>`,
      status: 'idea',
      wordCount: 65,
    },
  });

  const article5 = await prisma.article.create({
    data: {
      title: 'What I learned from walking slowly',
      content: `<p>I used to walk fast. City-fast. The kind of walking where you're already thinking about the next place before you've left the current one.</p>
<p>Then I hurt my knee and had to slow down. At first it felt like failure—all these people streaming past me, getting places faster. But somewhere in that enforced slowness, I started to notice things.</p>
<h2>The texture of attention</h2>
<p>When you walk slowly, you see differently. The cracks in the pavement become interesting. The way light falls on brick. The conversations you overhear in fragments.</p>
<p>Speed had made me blind to the ordinary. Slowness returned it.</p>`,
      status: 'drafting',
      wordCount: 118,
    },
  });

  console.log('Database seeded successfully');
  console.log(`Created ${5} articles`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
