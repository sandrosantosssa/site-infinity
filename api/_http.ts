import type { IncomingMessage, ServerResponse } from 'node:http';

// Tipos mínimos das funções da Vercel. Evitam depender de @vercel/node, que
// traz dezenas de pacotes (e vulnerabilidades) só para fornecer tipos.
export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export interface ApiResponse extends ServerResponse {
  status(code: number): ApiResponse;
  json(body: unknown): ApiResponse;
}
