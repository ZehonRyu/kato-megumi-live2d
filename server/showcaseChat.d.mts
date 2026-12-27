import type { IncomingMessage, ServerResponse } from 'node:http';

export function createShowcaseChatMiddleware(
  env?: Record<string, string | undefined>
): (
  req: IncomingMessage,
  res: ServerResponse,
  next?: (err?: unknown) => void
) => void;
