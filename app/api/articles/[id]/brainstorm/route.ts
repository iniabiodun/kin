import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { generateEllisResponse, streamEllisResponse, EllisUnavailableError, EllisStreamCutError } from '@/lib/llm';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const messages = await prisma.brainstormMessage.findMany({
    where: { articleId: id },
    orderBy: { createdAt: 'asc' },
  });

  return NextResponse.json(messages);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const body = await request.json();
    const { role, generateReply } = body;
    // The editor sidebar sends { message, context }; other callers send { content }.
    const content: unknown = body.content ?? body.message;

    if (typeof content !== 'string' || !content.trim()) {
      console.error('Brainstorm: missing message content in request body');
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const article = await prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      return NextResponse.json({ error: 'Article not found' }, { status: 404 });
    }

    const userMessage = await prisma.brainstormMessage.create({
      data: {
        articleId: id,
        role: role || 'user',
        content,
      },
    });

    if (role === 'ellis-bot' || generateReply === false) {
      return NextResponse.json({ userMessage });
    }

    // The latest 20 messages before this one, oldest first (the new message is passed separately)
    const previousMessages = (await prisma.brainstormMessage.findMany({
      where: { articleId: id, id: { not: userMessage.id } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })).reverse();

    const context = {
      articleTitle: article.title,
      articleContent: article.content,
      previousMessages: previousMessages.map(m => ({
        role: (m.role === 'assistant' || m.role === 'ellis-bot' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.content,
      })),
    };

    // Streaming: newline-delimited JSON events. Ellis's message is saved only once the stream completes.
    if (body.stream === true) {
      const it = streamEllisResponse(content, context)[Symbol.asyncIterator]();
      let first: IteratorResult<string>;
      try {
        // Wait for the first words before answering, so a failed start keeps the calm 503 path
        first = await it.next();
      } catch (error) {
        if (error instanceof EllisUnavailableError || error instanceof EllisStreamCutError) {
          return NextResponse.json({ error: 'ellis_unavailable', userMessage }, { status: 503 });
        }
        throw error;
      }
      const encoder = new TextEncoder();
      const body$ = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
          let full = '';
          send({ type: 'user', userMessage });
          try {
            let r = first;
            while (!r.done) {
              full += r.value;
              send({ type: 'delta', text: r.value });
              r = await it.next();
            }
            if (!full.trim()) {
              send({ type: 'unavailable' });
            } else {
              const assistantMessage = await prisma.brainstormMessage.create({
                data: { articleId: id, role: 'assistant', content: full },
              });
              send({ type: 'done', assistantMessage });
            }
          } catch (error) {
            // Cut off partway: the partial text is NOT saved as a complete reply
            if (!(error instanceof EllisStreamCutError)) {
              console.error('Brainstorm stream:', error instanceof Error ? error.message : String(error));
            }
            send({ type: 'cut', partial: full });
          } finally {
            controller.close();
          }
        },
        async cancel() {
          await it.return?.(undefined);
        },
      });
      return new Response(body$, {
        headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' },
      });
    }

    let ellisResponse: string;
    try {
      ellisResponse = await generateEllisResponse(content, context);
    } catch (error) {
      if (error instanceof EllisUnavailableError) {
        // Keep the user's message; don't save a fallback reply. The client shows a calm retry state.
        return NextResponse.json({ error: 'ellis_unavailable', userMessage }, { status: 503 });
      }
      throw error;
    }

    const assistantMessage = await prisma.brainstormMessage.create({
      data: {
        articleId: id,
        role: 'assistant',
        content: ellisResponse,
      },
    });

    return NextResponse.json({ userMessage, assistantMessage });
  } catch (error) {
    console.error('Error in brainstorm:', error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: 'Failed to process message' }, { status: 500 });
  }
}
