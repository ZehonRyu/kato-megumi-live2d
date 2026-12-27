import { loadEnv, type Plugin } from 'vite';
import { createShowcaseChatMiddleware } from './showcaseChat.mjs';

/** Adds /api/chat to both `vite dev` and `vite preview` with the same behavior as the prod server. */
export function showcaseChatPlugin(): Plugin {
  let middleware: ReturnType<typeof createShowcaseChatMiddleware> | null = null;
  return {
    name: 'showcase-chat',
    configResolved(config) {
      const fileEnv = loadEnv(config.mode, config.envDir || config.root, '');
      middleware = createShowcaseChatMiddleware({ ...fileEnv, ...process.env });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!middleware) {
          next();
          return;
        }
        middleware(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!middleware) {
          next();
          return;
        }
        middleware(req, res, next);
      });
    },
  };
}
