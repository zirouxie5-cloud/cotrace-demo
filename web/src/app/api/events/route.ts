import { getRealtimeBus, type RealtimeEvent } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  const encoder = new TextEncoder();
  const bus = getRealtimeBus();

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: RealtimeEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          cleanup?.();
        }
      };

      // Initial connection heartbeat + gentle retry interval
      controller.enqueue(
        encoder.encode(
          `retry: 3000\ndata: ${JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })}\n\n`
        )
      );

      const keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          cleanup?.();
        }
      }, 20000);

      // On Vercel Serverless, close cleanly before maxDuration so EventSource reconnects without 504
      const vercelTimer = process.env.VERCEL
        ? setTimeout(() => {
            cleanup?.();
            try {
              controller.close();
            } catch {
              // ignore already closed
            }
          }, 24000)
        : null;

      bus.on("event", send);

      cleanup = () => {
        clearInterval(keepAlive);
        if (vercelTimer) clearTimeout(vercelTimer);
        bus.off("event", send);
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
